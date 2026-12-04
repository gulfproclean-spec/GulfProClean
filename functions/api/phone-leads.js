// Phone leads from the AI phone assistant (functions/api/voice/lead.js,
// migrations/041_phone_leads.sql), for the "Phone leads" section of
// admin.html. Admin token only.
//
// GET /api/phone-leads                 newest 50 calls
// GET /api/phone-leads?before=<iso>    the 50 before that time
// GET /api/phone-leads?source=google   only leads from one source
// GET /api/phone-leads?type=commercial residential or commercial only
// GET /api/phone-leads?type=job_applicant people who called about a job
// Every answer also carries the count per source for the last 90 days.
import { neon } from '@neondatabase/serverless';
import { timingSafeEqualString } from '../_lib/auth.js';
import { LEAD_SOURCES, SERVICE_TYPES } from '../_lib/voice-lead.js';

function json(obj, status = 200) {
  return new Response(JSON.stringify(obj), {
    status,
    headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
  });
}

export async function onRequestGet({ env, request }) {
  const auth = request.headers.get('authorization');
  if (!env.ADMIN_TOKEN || !timingSafeEqualString(auth || '', `Bearer ${env.ADMIN_TOKEN}`)) {
    return json({ error: 'unauthorized' }, 401);
  }
  const sql = neon(env.DATABASE_URL);
  const url = new URL(request.url);
  const before = url.searchParams.get('before');
  const beforeTs = before && !Number.isNaN(Date.parse(before)) ? new Date(before).toISOString() : null;
  const s = url.searchParams.get('source') || '';
  // 'unknown' lists calls where the caller didn't say.
  const source = LEAD_SOURCES.includes(s) || s === 'unknown' ? s : null;
  const ty = url.searchParams.get('type') || '';
  const type = SERVICE_TYPES.includes(ty) ? ty : null;
  const applicants = ty === 'job_applicant';

  const leads = await sql`
    select id, created_at, caller_type, name, callback_number, caller_id, city, address, property_type, service_type, service, size,
           frequency, timing, email, notes, lead_source, source_detail, line
      from phone_leads
     where (${beforeTs}::timestamptz is null or created_at < ${beforeTs}::timestamptz)
       and (${source}::text is null
            or (${source}::text = 'unknown' and lead_source is null)
            or lead_source = ${source}::text)
       and (${type}::text is null or service_type = ${type}::text)
       and (${applicants}::boolean = false or caller_type = 'job_applicant')
     order by created_at desc
     limit 50
  `;
  const types = await sql`
    select case when caller_type = 'job_applicant' then 'job_applicant' else coalesce(service_type, 'unknown') end as type, count(*)::int as calls
      from phone_leads
     where created_at > now() - interval '90 days'
     group by 1
     order by 2 desc, 1
  `;
  const counts = await sql`
    select coalesce(lead_source, 'unknown') as source, count(*)::int as calls
      from phone_leads
     where created_at > now() - interval '90 days'
     group by 1
     order by 2 desc, 1
  `;
  return json({ leads, counts, types });
}

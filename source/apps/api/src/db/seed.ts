/**
 * One realistic circle, so every screen in both apps has something true to render
 * on the first run. Sample names and figures — nothing here is a real family.
 *
 *   npm run seed            add the demo circle if it is not there
 *   npm run seed -- --fresh wipe the schema first, then seed
 */
import { DateTime } from 'luxon';
import { fileURLToPath } from 'node:url';
import { config } from '../config.js';
import { pool, tx } from './pool.js';
import { migrate, resetSchema } from './migrate.js';

const IST = 'Asia/Kolkata';
const now = DateTime.now().setZone(IST);
const at = (daysAgo: number, hour: number, minute = 0) =>
  now.minus({ days: daysAgo }).set({ hour, minute, second: 0, millisecond: 0 }).toJSDate();
const ahead = (days: number, hour: number) =>
  now.plus({ days }).set({ hour, minute: 0, second: 0, millisecond: 0 }).toJSDate();

export async function seed(): Promise<{ circleId: string; users: Record<string, string> }> {
  if (config.isProd) throw new Error('The demo family is not for the live site: its phone numbers are public.');
  return tx(async (c) => {
    const q = async <T = any>(sql: string, params: unknown[] = []): Promise<T> =>
      (await c.query(sql, params as any[])).rows[0] as T;

    const mkUser = (phone: string, name: string, tz: string, staff = false, locale = 'en') =>
      q<{ id: string }>(
        `insert into users (phone_e164, full_name, timezone, is_staff, locale)
         values ($1,$2,$3,$4,$5)
         on conflict (phone_e164) do update set full_name = excluded.full_name
         returning id`,
        [phone, name, tz, staff, locale],
      );

    const simran = await mkUser('+61400111222', 'Simran Kaur', 'Australia/Melbourne');
    const gurpreet = await mkUser('+14155550133', 'Gurpreet Singh', 'America/Los_Angeles');
    const harbans = await mkUser('+919876500001', 'Harbans Singh', IST, false, 'pa');
    const navjot = await mkUser('+919876500002', 'Navjot Kaur', IST, true);
    const desk = await mkUser('+916239007595', 'Sambhal 24/7 desk', IST, true);

    await c.query('update users set is_desk = true where id = $1', [desk.id]);
    const admin = await mkUser('+919876500003', 'Sambhal office', IST, true);
    await c.query('update users set is_admin = true where id = $1', [admin.id]);

    const existing = await q<{ id: string } | undefined>(
      "select id from care_circles where elder_name = 'Harbans Singh' limit 1",
    );
    if (existing?.id) {
      return { circleId: existing.id, users: { simran: simran.id, navjot: navjot.id, harbans: harbans.id, desk: desk.id, gurpreet: gurpreet.id, admin: admin.id } };
    }

    const circle = await q<{ id: string }>(
      `insert into care_circles (elder_name, elder_dob, city, address, timezone)
       values ('Harbans Singh', date '1948-03-11', 'Ludhiana', 'Model Town, Ludhiana, Punjab', $1)
       returning id`,
      [IST],
    );

    const member = (userId: string, role: string, relationship?: string) =>
      c.query(
        'insert into circle_members (circle_id, user_id, role, relationship) values ($1,$2,$3,$4)',
        [circle.id, userId, role, relationship ?? null],
      );
    await member(simran.id, 'owner', 'daughter');
    await member(gurpreet.id, 'member', 'son');
    await member(harbans.id, 'elder', 'self');
    await member(navjot.id, 'coordinator');
    await member(desk.id, 'desk');
    await c.query('insert into coordinator_assignments (circle_id, user_id) values ($1,$2)', [circle.id, navjot.id]);

    await c.query(
      "insert into subscriptions (circle_id, plan_code, billing_ccy, renews_on) values ($1,'care_plus','AUD',$2)",
      [circle.id, now.plus({ months: 1 }).startOf('month').toISODate()],
    );
    await c.query(
      `insert into invoices (circle_id, period_start, period_end, amount_inr, amount_billed, billed_ccy, status, issued_on)
       values ($1,$2,$3,7000,128.40,'AUD','paid',$2)`,
      [circle.id, now.startOf('month').toISODate(), now.endOf('month').toISODate()],
    );

    /* ------------------------------------------------------------- care */

    const tasks: [string, string, string, string, string | null, number | null, string | null][] = [
      ['finance', 'bill', 'Electricity — PSPCL', 'done', now.minus({ days: 3 }).toISODate(), 2140, 'monthly'],
      ['finance', 'bill', 'Water & sewerage', 'done', now.minus({ days: 3 }).toISODate(), 380, 'monthly'],
      ['finance', 'bill', 'Broadband', 'done', now.minus({ days: 10 }).toISODate(), 999, 'monthly'],
      ['finance', 'property_tax', 'Property tax', 'scheduled', now.plus({ days: 22 }).toISODate(), 4600, 'yearly'],
      ['finance', 'fd_renewal', 'Fixed deposit — PNB', 'needs_family', now.plus({ days: 12 }).toISODate(), null, null],
      ['finance', 'kyc', 'Bank KYC re-verification', 'in_progress', now.plus({ days: 6 }).toISODate(), null, null],
      ['finance', 'life_certificate', 'Pension life certificate', 'open', now.plus({ days: 40 }).toISODate(), null, 'yearly'],
      ['finance', 'insurance_premium', 'Health policy premium — Star Senior', 'open', now.plus({ days: 18 }).toISODate(), 31200, 'yearly'],
      ['safety', 'repair', 'Tighten the first-floor stair railing', 'in_progress', now.plus({ days: 2 }).toISODate(), null, null],
      ['safety', 'repair', 'Geyser repair', 'done', now.minus({ days: 8 }).toISODate(), 1450, null],
      ['safety', 'fitting', 'Raised toilet seat', 'needs_family', null, 2800, null],
      ['safety', 'audit', 'Quarterly safety audit', 'scheduled', now.plus({ days: 60 }).toISODate(), null, 'yearly'],
      ['mobility', 'escort', 'Escort to cardiology review', 'scheduled', now.plus({ days: 4 }).toISODate(), null, null],
      ['companionship', 'visit', 'Fortnightly companion visit', 'done', now.minus({ days: 1 }).toISODate(), null, 'monthly'],
      ['addon', 'physio', 'Physiotherapy — knee, session 6 of 12', 'in_progress', now.plus({ days: 1 }).toISODate(), null, null],
    ];
    for (const [area, kind, title, status, due, amount, recurrence] of tasks) {
      await c.query(
        `insert into tasks (circle_id, area, kind, title, status, due_on, amount_inr, recurrence, created_by, completed_at)
         values ($1,$2,$3,$4,$5,$6,$7,$8,$9, case when $5='done' then now() - interval '2 days' else null end)`,
        [circle.id, area, kind, title, status, due, amount, recurrence, navjot.id],
      );
    }

    await c.query(
      `insert into appointments (circle_id, kind, title, clinician, facility, scheduled_for, escort_user, transport, created_by)
       values ($1,'doctor','Cardiology review','Dr. Amrit Gill','Hero DMC Heart Institute',$2,$3,'Cab booked',$4),
              ($1,'checkup','Quarterly health check-up',null,'Home sample collection',$5,$3,'At home',$4),
              ($1,'physio','Physiotherapy — knee',null,'At home',$6,$3,null,$4)`,
      [circle.id, ahead(4, 11), navjot.id, navjot.id, ahead(15, 8), ahead(1, 17)],
    );
    await c.query(
      `insert into appointments (circle_id, kind, title, clinician, facility, scheduled_for, escort_user, status, summary, created_by)
       values ($1,'doctor','Cardiology review','Dr. Amrit Gill','Hero DMC Heart Institute',$2,$3,'done',
               'BP 128/82. Medication unchanged, review in three months. Dr. Gill suggested a short walk after dinner.',$3)`,
      [circle.id, at(28, 10), navjot.id],
    );

    const meds: [string, string, { time: string; label: string }[]][] = [
      ['Telmisartan 40mg', '1 tablet', [{ time: '08:00', label: 'Morning' }]],
      ['Metformin 500mg', '1 tablet', [{ time: '09:00', label: 'After breakfast' }, { time: '21:00', label: 'After dinner' }]],
      ['Calcium + D3', '1 tablet', [{ time: '21:30', label: 'Night' }]],
    ];
    for (const [name, dose, schedule] of meds) {
      const m = await q<{ id: string }>(
        'insert into medications (circle_id, name, dose, schedule, started_on) values ($1,$2,$3,$4, current_date - 200) returning id',
        [circle.id, name, dose, JSON.stringify(schedule)],
      );
      // 30 days of dose history, with a few evening doses missed — honest, not perfect.
      for (let d = 30; d >= 0; d -= 1) {
        for (const slot of schedule) {
          const [h, min] = slot.time.split(':').map(Number);
          const due = now.minus({ days: d }).set({ hour: h!, minute: min!, second: 0, millisecond: 0 });
          if (due > now) continue;
          const missed = h! >= 21 && d % 9 === 0;
          await c.query(
            'insert into medication_logs (medication_id, due_at, taken_at) values ($1,$2,$3) on conflict do nothing',
            [m.id, due.toJSDate(), missed ? null : due.plus({ minutes: 12 }).toJSDate()],
          );
        }
      }
    }

    for (const [daysAgo, sys, dia, pulse, weight, sugar] of [
      [28, 128, 82, 74, 71.2, 112], [14, 131, 84, 78, 71.0, 108], [3, 126, 80, 72, 70.8, 105],
    ] as const) {
      await c.query(
        `insert into vitals (circle_id, measured_at, systolic, diastolic, pulse, weight_kg, fasting_sugar, created_by)
         values ($1,$2,$3,$4,$5,$6,$7,$8)`,
        [circle.id, at(daysAgo, 9), sys, dia, pulse, weight, sugar, navjot.id],
      );
    }

    await c.query(
      `insert into safety_audits (circle_id, scored_on, score, findings, next_due_on, created_by)
       values ($1, current_date - 21, 8, $2, current_date + 70, $3),
              ($1, current_date - 112, 7, $4, current_date - 21, $3)`,
      [
        circle.id,
        JSON.stringify([
          { item: 'Grab bars — bathroom', done: true, note: 'Installed 12 Jun, checked every visit' },
          { item: 'Anti-skid mats', done: true, note: 'Bathroom and kitchen, replaced this month' },
          { item: 'Night lights on the corridor', done: true, note: 'Motion sensor, hall to bathroom' },
          { item: 'Raised toilet seat', done: false, note: 'Recommended — awaiting the family’s go-ahead' },
          { item: 'First-floor stair railing', done: false, note: 'Loose; carpenter booked' },
        ]),
        navjot.id,
        JSON.stringify([{ item: 'Grab bars — bathroom', done: false, note: 'Recommended' }]),
      ],
    );

    await c.query(
      `insert into devices (circle_id, kind, label, status, battery_pct, last_tested_at) values
        ($1,'pendant','Wearable pendant','ok',78, now() - interval '6 days'),
        ($1,'pull_cord','Bedside pull cord','ok',null, now() - interval '6 days'),
        ($1,'camera','Main gate','ok',null, now() - interval '1 day'),
        ($1,'camera','Drawing room','ok',null, now() - interval '1 day')`,
      [circle.id],
    );

    await c.query(
      `insert into insurance_policies (circle_id, insurer, product, policy_no, cashless, tpa_name, tpa_phone, premium_due_on)
       values ($1,'Star Health','Senior Citizens Red Carpet','SH-4471-2219', true,'Medi Assist','+911800000000', current_date + 18)`,
      [circle.id],
    );
    await c.query(
      `insert into hospital_tieups (circle_id, name, speciality, distance_km, eta_minutes, phone, position) values
        ($1,'Hero DMC Heart Institute','Cardiology',3.2,9,'+911612300000',1),
        ($1,'SPS Hospital','Multi-speciality, 24h casualty',4.1,12,'+911612400000',2)`,
      [circle.id],
    );
    await c.query(
      `insert into emergency_contacts (circle_id, name, role, phone, user_id, call_order) values
        ($1,'Navjot Kaur','Dedicated coordinator','+919876500002',$2,1),
        ($1,'Sambhal 24/7 desk','Emergency line','+916239007595',$3,2),
        ($1,'Dr. Amrit Gill','Cardiologist, Hero DMC','+911612300001',null,3),
        ($1,'Mr. Sethi','Neighbour, two doors down — has a spare key','+919815500000',null,4),
        ($1,'Simran Kaur','Daughter, Melbourne','+61400111222',$4,5)`,
      [circle.id, navjot.id, desk.id, simran.id],
    );
    await c.query(
      `insert into scam_reports (circle_id, happened_on, channel, summary, action_taken, created_by)
       values ($1, current_date - 5, 'phone call',
               'Caller claimed to be from the bank and asked for an OTP.',
               'He hung up and called Navjot. Number reported and blocked.', $2)`,
      [circle.id, navjot.id],
    );

    /* ------------------------------------------------------------- feed */

    const updates: [number, number, string, string, string][] = [
      [0, 9, 'call', 'Morning check-in call', 'Slept well, ate breakfast, no complaints. Asked about the grandchildren’s school holidays.'],
      [1, 17, 'visit', 'Companion visit', 'Two hours — tea, the newspaper, and a slow walk to the gurudwara corner. He was in good spirits.'],
      [1, 20, 'video_call', 'Video call with family', '35 minutes with Simran and the children. He showed them the new tulsi plant.'],
      [2, 18, 'photo', 'Photos from the evening walk', 'Three photos from Model Town park.'],
      [3, 11, 'money', 'Electricity and water bills paid', 'Both cleared before the due date. Receipts filed under this month.'],
      [5, 15, 'safety', 'Scam call stopped', 'A caller claiming to be from the bank asked for an OTP. He hung up and called me. Number reported.'],
      [8, 12, 'task', 'Geyser repaired', 'Vetted electrician, quote shared before the work started.'],
      [14, 19, 'festival', 'Festival note', 'Sweets and a small puja arranged at home, the way his wife used to.'],
      [28, 13, 'doctor', 'Doctor visit — Dr. Gill, cardiology', 'BP 128/82. Medication unchanged, review in three months. Escorted door to door; prescription uploaded.'],
    ];
    for (const [daysAgo, hour, kind, title, body] of updates) {
      await c.query(
        'insert into updates (circle_id, kind, title, body, occurred_at, created_by) values ($1,$2,$3,$4,$5,$6)',
        [circle.id, kind, title, body, at(daysAgo, hour), navjot.id],
      );
    }

    await c.query(
      `insert into messages (circle_id, sender_id, body, sent_at) values
        ($1,$2,'Good evening ji. I am with Papa now — he has had tea and we are heading out for the walk.', $4),
        ($1,$3,'Thank you Navjot. Did he take the evening tablet?', $5),
        ($1,$2,'Yes, at 8pm before dinner. One thing — the stair railing is loose, the carpenter comes Tuesday.', $6)`,
      [circle.id, navjot.id, simran.id, at(1, 17), at(1, 22), at(1, 22, 15)],
    );

    const req = await q<{ id: string }>(
      `insert into requests (circle_id, raised_by, category, body, urgency, status)
       values ($1,$2,'doctor','Papa''s eye check-up is overdue. Can someone take him to Dr. Sandhu this week and carry the old reports?','normal','assigned')
       returning id`,
      [circle.id, simran.id],
    );
    await c.query(
      `insert into request_events (request_id, status, note, actor_id, at) values
        ($1,'received',null,$2, now() - interval '2 days'),
        ($1,'assigned','Navjot is calling the clinic for a slot.',$3, now() - interval '1 day')`,
      [req.id, simran.id, navjot.id],
    );

    /* ----------------------------------------------------------- report */

    const lastMonth = now.minus({ months: 1 }).startOf('month');
    await c.query(
      `insert into reports (circle_id, month, narrative, stats, recommendations, published_at, published_by)
       values ($1,$2,$3,$4,$5, $6, $7)`,
      [
        circle.id,
        lastMonth.toISODate(),
        'Papa has had a steady month. He is eating on time and the evening walk has become a habit — he now waits for me at the gate. ' +
        'He speaks about the monsoon and about Simran’s children constantly. The one thing I would watch is the stairs: he holds the ' +
        'railing tightly, which is why I have asked for it to be tightened and for the raised toilet seat to be approved.',
        JSON.stringify({ visits: 4, calls: 26, doctor_visits: 2, video_calls: 3, tasks_done: 17, emergencies: 0 }),
        JSON.stringify([
          'Approve the raised toilet seat and the stair railing work',
          'Confirm the FD renewal before it matures',
          'Add a weekly physiotherapy session while the knee is improving',
        ]),
        lastMonth.plus({ months: 1 }).set({ hour: 8 }).toJSDate(),
        navjot.id,
      ],
    );

    return {
      circleId: circle.id,
      users: { simran: simran.id, gurpreet: gurpreet.id, harbans: harbans.id, navjot: navjot.id, desk: desk.id, admin: admin.id },
    };
  });
}

const invokedDirectly = process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1];
if (invokedDirectly) {
  const fresh = process.argv.includes('--fresh');
  (async () => {
    if (fresh) await resetSchema();
    else await migrate();
    const out = await seed();
    console.log(`seeded circle ${out.circleId}`);
    console.log('sign in as any of these with any code (OTP_ECHO_IN_RESPONSE=true):');
    console.log('  +61400111222  Simran Kaur    owner, Melbourne');
    console.log('  +14155550133  Gurpreet Singh member, Los Angeles');
    console.log('  +919876500001 Harbans Singh  elder, Ludhiana');
    console.log('  +919876500002 Navjot Kaur    coordinator');
    console.log('  +916239007595 Sambhal desk   24/7 desk');
    console.log('  +919876500003 Sambhal office admin panel');
    await pool.end();
  })().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}

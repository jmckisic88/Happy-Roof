/* ============================================================
   Happy Roof — Roofing Assistant Chatbot
   chat.js  |  Embedded on all pages
   ============================================================
   Features:
   - Floating chat widget (bottom-right)
   - Roofing knowledge base with intent matching
   - Conversation summary → email (info@happyroof.com)
   - Live operator escalation (SMS, number TBD)
   ============================================================ */

(function () {
  'use strict';

  // ── Office closures (dates live in src/data/holiday-closure.ts; the layout
  //    exposes the ones that haven't ended as window.HR_CLOSURES) ──
  const HOLIDAY = (function () {
    const now = Date.now();
    const list = Array.isArray(window.HR_CLOSURES) ? window.HR_CLOSURES : [];
    return list.find(c => now >= Date.parse(c.showFrom) && now < Date.parse(c.endsAt)) || null;
  })();
  const HOLIDAY_HOURS = HOLIDAY
    ? `\n📅 **Closed ${HOLIDAY.datesLong} for ${HOLIDAY.occasion}.** Back ${HOLIDAY.reopens}. ${HOLIDAY.phoneNote}`
    : '';
  const HOLIDAY_EMERGENCY = HOLIDAY
    ? `\n\n📅 **We're closed ${HOLIDAY.datesLong} for ${HOLIDAY.occasion}.** ${HOLIDAY.phoneNote}`
    : '';
  const HOLIDAY_FOLLOWUP = HOLIDAY
    ? `\n\nHeads up: we're closed ${HOLIDAY.datesLong} for ${HOLIDAY.occasion}. We'll still check messages, and we'll follow up by ${HOLIDAY.reopens}.`
    : '';
  // While closed, the chat points people to text or email instead of calling
  // (Josh, 2026-12-24). The office line takes texts; voicemail is still checked.
  const PHONE_VERB = HOLIDAY ? 'Text' : 'Call';

  // GoNano questions often also contain "cost", "do you offer", "warranty",
  // "help" or "shingle", which the generic entries below would catch first.
  // Those entries skip any message that names GoNano so it reaches the GoNano answer.
  const GONANO_WORDS = ['gonano', 'go nano', 'nuroof', 'rejuv'];

  // Florida s. 489.147(1)(a): a reply that encourages contacting us about a
  // roof-damage insurance claim (wind or hail) must state these three
  // sentences at 12pt (16px) or larger AND at least half the largest font in
  // the message. Bubble text is .88rem, so the notice renders at 16px.
  // Keep the wording verbatim (same as src/components/ClaimNotice.astro).
  const FL_NOTICE_MARK = '[[FL_NOTICE]]';
  const FL_NOTICE = [
    'The consumer is responsible for payment of any insurance deductible.',
    'It is insurance fraud punishable as a felony of the third degree for a contractor to knowingly or willfully, and with intent to injure, defraud, or deceive, pay, waive, or rebate all or part of an insurance deductible applicable to payment to the contractor for repairs to a property covered by a property insurance policy.',
    'It is insurance fraud punishable as a felony of the third degree to intentionally file an insurance claim containing any false, incomplete, or misleading information.'
  ];
  const FL_NOTICE_HTML =
    '<span class="hr-fl-notice" style="display:block;margin-top:.8rem;padding-top:.7rem;border-top:1px solid #3D3D3D;font-size:16px;line-height:1.45;color:#F2F2F2">' +
    '<span style="display:block;font-size:16px;font-weight:800;margin-bottom:.35rem">Florida law requires us to tell you:</span>' +
    FL_NOTICE.map((t, i) => '<span style="display:block;font-size:16px;margin-bottom:.4rem">' + (i + 1) + '. ' + t + '</span>').join('') +
    '</span>';

  // A visitor message about insurance, claims, adjusters or deductibles. It
  // skips the lead-qualification questions, and whichever entry answers it,
  // the reply carries the Florida notice above.
  const CLAIM_RE = /\b(insurance|insurer|adjusters?|deductibles?|claims?)\b/i;

  // ── Knowledge base ──────────────────────────────────────────
  const KB = [
    {
      // Padded so they only match whole words ("hi" was matching "which" and "shingle").
      intents: [' hello ',' hi ',' hey ',' howdy ','good morning','good afternoon','good evening',' start ',' help '],
      // weak: the greeting answers only when no other entry matches, so
      // "Hey, my roof is leaking" or "Can you help with my claim?" get the real answer.
      weak: true,
      unless: GONANO_WORDS,
      response: `Hey there! 👋 I'm the Happy Roof assistant. I can answer questions about our roofing services, pricing, warranties, and more.\n\nWhat can I help you with today?`,
      quick: ['Get a free estimate','What services do you offer?','How much does a roof cost?','Emergency repair']
    },
    {
      intents: ['estimate','quote','price','cost','how much','free estimate','free inspection','ballpark','rough estimate'],
      unless: GONANO_WORDS,
      response: `Great question! We offer **free estimates** with no obligation.\n\n${HOLIDAY ? '📱 Text us at' : '📞 Call or text us at'} **(813) 595-7663**\n🕐 Mon–Fri 9am–5pm${HOLIDAY_HOURS}\n\nWant a **rough ballpark right now?** I can calculate a price range based on your roof type and home size — just know it's an estimate that needs a real inspection to confirm.\n\nOr fill out the quick estimate form on our home page and we'll get back to you within 1 business day.`,
      quick: ['Get a rough ballpark estimate','Yes, contact me','What affects roof cost?']
    },
    {
      // Ahead of the services entry on purpose: "Do you serve Pensacola?" would
      // otherwise match its 'do you' and get the generic services list.
      // Leaks, emergencies and storm/insurance questions skip it (unless) and
      // reach their own answers further down.
      intents: ['pensacola','pcola','escambia','santa rosa county','gulf breeze','navarre',' milton ',' pace ','warrington','perdido','cantonment','molino','okaloosa','fort walton','destin','niceville','crestview','mary esther','emerald coast','panhandle'],
      unless: ['leak','emergency','urgent','flooding','asap','right now','storm','hurricane','damage','insurance','claim'],
      response: `We're in the Panhandle! 🎉 Our **Pensacola office**:\n\n📍 14 W Jordan St, Suite 260G, Pensacola, FL (by appointment)\n${HOLIDAY ? '📱 Text' : '📞 Call or text'} **(813) 595-7663**, Mon–Fri 9am–5pm${HOLIDAY_HOURS}\n\nWe serve Escambia, Santa Rosa, and Okaloosa counties, including Pensacola, Gulf Breeze, Navarre, Fort Walton Beach, and Destin. Estimates are always free.\n\nNot sure if we cover your street? Give us a call and we'll let you know!`,
      quick: ['Get a quote',`${PHONE_VERB} us`,'Services offered']
    },
    {
      intents: ['service','offer','do you','what do','what can','residential','commercial','repair','replace','replacement','reroof','re-roof'],
      // Insurance and storm questions go to the storm answer below, which was
      // legally reviewed and carries the Florida claim notice.
      unless: [...GONANO_WORDS, 'insurance', 'claim', 'adjuster', 'deductible', 'storm', 'hail', ' wind ', ' winds ', 'hurricane'],
      response: `Happy Roof covers everything roofing-related:\n\n🏠 **Residential**: Shingle, tile, metal, flat roof replacements & repairs\n🏢 **Commercial**: Flat, TPO, mod-bit, and low-slope systems\n🔍 **Inspections**: Free roof inspections & storm damage assessments\n⚡ **Emergency**: 48-hr response for active leaks in Tampa Bay\n🌧️ **Storm Damage**: Wind and hail damage repair, with photo documentation\n🏗️ **Gutters**: Installation and repair\n\nAll work managed by our licensed team with quality oversight on every project. What type of project do you have?`,
      quick: ['Roof replacement','Roof repair','Emergency leak','Storm damage']
    },
    {
      intents: ['warranty','guarantee','how long','15 year','10 year','workmanship'],
      unless: GONANO_WORDS,
      response: `Happy Roof stands behind its work with industry-leading warranties:\n\n✅ **Up to 15-Year Workmanship Warranty** — Shingle, Metal & Tile roofs\n✅ **10-Year Workmanship Warranty** — Flat roof installations\n✅ **Manufacturer warranties** — Up to lifetime on qualifying Owens Corning shingles (we're an OC Preferred Contractor)\n\nOur workmanship warranty is *in addition* to the manufacturer's material warranty, giving you dual coverage. Any other questions?`,
      quick: ['What brands do you use?','Get a free estimate','Contact the team']
    },
    {
      intents: ['brand','material','owens','corning','tile','shingle','metal','tpo','flat','membrane'],
      unless: GONANO_WORDS,
      response: `Happy Roof installs the full range of residential roofing systems:\n\n🔶 **Shingles** — Owens Corning Duration, TruDefinition, Oakridge, Berkshire (we're a Preferred Contractor). GAF, Titan, Atlas by request.\n🧱 **Tile** — Concrete and clay in barrel, S-tile, and flat profiles. We source from multiple suppliers (Crown, Eagle, Boral) to match your home.\n⚙️ **Metal** — 24/26 gauge 5V exposed-fastener, standing seam (clip + mechanical-lock), stone-coated steel. TriCounty, ABO, MBCI.\n🏗️ **Flat** — TPO, mod-bit, torch-down for low-slope sections.\n\nWant help choosing the right material?`,
      quick: ['What lasts longest?','Which is most affordable?','Get a quote']
    },
    {
      intents: ['rejuvenation','rejuvinate','rejuvanation','gonano','go nano','nano','nuroof','roof rejuvenation','extend my roof','extend roof','old roof','not ready to replace','not ready for a new roof','life extension','roof life'],
      response: `Glad you asked. As a **Certified GoNano Contractor**, we offer **GoNano NuRoof** Structural Roof Rejuvenation in the Tampa Bay area. If your shingle roof is under 20 years old and still has life in it, it can extend the roof's life without a full replacement.\n\n✨ Nano-penetrating treatment, applied in one day\n🛡️ **GoNano NuRoof Fortify** (roofs 0 to 5 years): 15-year hard warranty\n🛡️ **GoNano NuRoof Revive** (roofs 5 to 20 years): 10-year hard warranty\n💰 Typically a fraction of the cost of replacement\n\nAll assessments are subject to an inspection, so we'll confirm the right fit for your roof before you decide. Want to see if your roof qualifies, or learn more about how it works?`,
      quick: ['See GoNano details','Schedule a free inspection']
    },
    {
      intents: ['see gonano','gonano details','gonano page','learn about gonano','more about gonano'],
      response: `Taking you to the GoNano page!`,
      quick: []
    },
    {
      intents: ['emergency','leak','urgent','active leak','flooding','water','storm hit','night','weekend','asap','right now'],
      response: `⚡ **Emergency roofing situation? ${HOLIDAY ? 'Text us:' : 'Call us directly:'}**\n\n${HOLIDAY ? '📱' : '📞'} **(813) 595-7663**${HOLIDAY_EMERGENCY}\n\nIn the Tampa Bay area, we offer **48-hour emergency response** for active leaks and storm damage. For after-hours emergencies, leave a voicemail with your name, address, and situation and we'll call back as soon as possible.\n\nStay safe and avoid the affected area if possible. Is there anything else I can help with?`,
      quick: ['Contact the team','Storm damage help','Insurance questions']
    },
    {
      intents: ['storm','hurricane','wind','hail','damage','insurance','claim','adjuster','deductible'],
      response: `Storm damage to your roof? Here's how we work as insurance restoration specialists:\n\n1️⃣ **Free storm damage inspection**: we document everything\n2️⃣ **Detailed written estimate**: itemized, so you can share it with your insurance company\n3️⃣ **Meet your adjuster**: we can walk through the damage and our estimate on-site\n4️⃣ **Expert installation**: no shortcuts, all code-compliant\n\nWe coordinate with other licensed trades when your repair requires it. Questions about your policy or coverage are best answered by your insurer or agent. You are responsible for your deductible, and we never waive, pay or rebate it. Want to schedule a free inspection?${FL_NOTICE_MARK}`,
      quick: ['Schedule inspection',`${PHONE_VERB} (813) 595-7663`,'How long does it take?']
    },
    {
      intents: ['how long','timeline','days','weeks','project','schedule','how fast','turnaround'],
      response: `Timelines vary by project type:\n\n🏠 **Residential replacement**: typically 1–2 days once materials arrive\n🔧 **Repair**: in Tampa Bay, often same week, sometimes next day\n🏢 **Commercial**: 2–7 days depending on size\n📋 **Permit & ordering**: 1–2 weeks before install\n\nWe'll give you a specific timeline during your free estimate. Want to get the process started?`,
      quick: ['Schedule estimate',`${PHONE_VERB} us now`,'More questions']
    },
    {
      intents: ['location','where','address','oldsmar','tampa','clearwater','st pete','pinellas','hillsborough','pasco','county','serve','area'],
      response: `Happy Roof has two offices:\n\n📍 **Tampa Bay:** 141 Stevens Ave #12, Oldsmar, FL, serving Hillsborough, Pinellas, and Pasco counties\n📍 **Pensacola:** 14 W Jordan St, Suite 260G, Pensacola, FL (by appointment), serving Escambia, Santa Rosa, and Okaloosa counties\n\nIf you're not sure if we serve your area, just call us at **(813) 595-7663** and we'll let you know!\n\nAnything else I can help with?`,
      quick: ['Get a quote',`${PHONE_VERB} us`,'Services offered']
    },
    {
      intents: ['license','licensed','insured','bonded','certified','credential','ccc'],
      response: `Yes — Happy Roof is fully licensed, bonded, and insured:\n\n📋 **State License:** #CCC1337380\n🛡️ **Fully insured** — general liability + workers' comp\n✅ **Owens Corning Preferred** contractor\n\nYou can verify our license at myfloridalicense.com. Peace of mind, always.`,
      quick: ['Get an estimate','Learn about warranties','Contact us']
    },
    {
      intents: ['pay','payment','finance','financing','credit','deposit','cash','check','down payment'],
      response: `We accept multiple payment methods including check, credit card, and ACH bank transfer. Financing options may be available — ask your project manager during your estimate appointment.\n\nWe typically collect a deposit at signing and final payment upon job completion. No payment is due until you're satisfied with the work.\n\nWant to get an estimate started?`,
      quick: ['Schedule estimate',`${PHONE_VERB} (813) 595-7663`,'Other questions']
    },
    {
      intents: ['referral','refer','friend','family','bonus','earn','reward'],
      response: `🎉 Our referral program pays **up to $1,000 per referral!**\n\n💵 **Tier 1** · Estimate completed: **$50**\n💵 **Tier 2** · Roof replacement up to $13,500: **$100**\n💵 **Tier 3** · Roof replacement up to $27,000: **$200**\n💵 **Tier 4** · Roof replacement up to $40,000: **$300**\n💵 **Tier 5** · Roof replacement $40,000 – $75,000: **$500**\n💵 **Tier 6** · Roof replacement $75,000+: **$1,000**\n\nTiers stack: if your referral completes an estimate *and* closes a job, you earn both payouts. No cap, no expiration. Retail (out-of-pocket) work only: insurance claim jobs are not eligible, and estimates for work that may be paid by insurance don't earn the $50. Visit our Referrals page to learn more!`,
      quick: ['Go to referral page','How do I get paid?','More questions']
    },
    {
      intents: ['contact','phone','call','email','reach','talk','speak','human','person','office','hours'],
      response: `Here's how to reach the Happy Roof team:\n\n${HOLIDAY ? '📱 **Text:**' : '📞 **Phone/Text:**'} (813) 595-7663\n📧 **Email:** info@happyroof.com\n🕐 **Office Hours:** Mon–Fri 9am–5pm${HOLIDAY_HOURS}\n📍 **Tampa Bay office:** 141 Stevens Ave #12, Oldsmar, FL\n📍 **Pensacola office:** 14 W Jordan St, Suite 260G, Pensacola, FL (by appointment)\n🌐 **Web:** happyroof.com\n\nFor after-hours emergencies, leave a voicemail and we'll respond as soon as possible.`,
      quick: ['Request live operator','Send message summary','Other questions']
    },
    {
      intents: ['operator','agent','human','live','real person','talk to someone','representative'],
      response: `I'll connect you with a live team member! 🔗\n\nThe fastest way to reach us:\n${HOLIDAY ? '📱 **Text:**' : '📞 **Call/Text:**'} (813) 595-7663\n📧 **Email:** info@happyroof.com${HOLIDAY_HOURS}\n\nOr I can **send a summary of our conversation** to our team so they have full context when they reach out to you. Would you like me to do that?`,
      quick: ['Yes, send summary to team',`${PHONE_VERB} (813) 595-7663`,'Keep chatting']
    },
    {
      intents: ['send summary','email summary','summarize','send chat','forward conversation','notify team'],
      response: `_send_summary_`,
      quick: []
    },
    {
      intents: ['thank','thanks','thank you','appreciate','helpful','great','awesome','perfect'],
      response: `Happy to help! 😊 That's what we're here for.\n\nIf you ever need a free roof estimate or have more questions, don't hesitate to reach out:\n\n${HOLIDAY ? '📱' : '📞'} **(813) 595-7663**\n🌐 **happyroof.com**\n\nHave a great day!`,
      quick: ['Get a free estimate','Visit referral program']
    },
    {
      intents: ['component','anatomy','parts','deck','decking','underlayment','ice and water','ice & water','sheathing','roof parts','what is a roof made','drip edge','ridge cap','fascia','roof layer'],
      response: `A roof is built from several key layers that work together:\n\n🪵 **Deck/Sheathing** — The wood base (OSB or plywood) everything attaches to\n📄 **Underlayment** — Synthetic or felt water-resistant barrier on the deck\n🧊 **Ice & Water Shield** — Self-adhering membrane at eaves, valleys, and penetrations\n🏠 **Shingles / Tile / Metal** — The visible outer layer you see\n🔧 **Flashing** — Metal pieces at joints, valleys, and penetrations to block water\n🔲 **Drip Edge** — Metal channel along eaves and rakes to direct water clear of the fascia\n⛰️ **Ridge Cap** — Specialty shingles that cap the peak\n🌬️ **Ventilation** — Soffit (intake) and ridge (exhaust) vents regulate attic temperature\n\nA failure in any single layer can cause leaks or structural damage. We inspect all of them during our free roof inspection.`,
      quick: ['Signs of roof damage','How long does a roof last?','Get a free inspection']
    },
    {
      intents: ['sign','damage','failing','bad roof','curling','cracking','granule','missing shingle','moss','algae','sagging','ceiling stain','dark spot','roof problem','need new roof'],
      response: `Common signs your roof needs attention:\n\n⚠️ **Curling or buckling shingles** — age or poor attic ventilation\n⚠️ **Missing shingles** — exposed deck is an immediate water risk\n⚠️ **Granule loss** — bare patches on shingles or granules collecting in gutters\n⚠️ **Moss or algae growth** — traps moisture and accelerates shingle breakdown\n⚠️ **Sagging areas** — possible deck rot or structural failure — urgent!\n⚠️ **Interior ceiling stains or active drips** — water is already inside\n⚠️ **Cracked or split shingles** — common after hail or significant age\n⚠️ **Daylight visible through roof boards** (from attic) — gaps in the system\n⚠️ **Gutters full of shingle granules** — a sign shingles are near end of life\n\nIf you're seeing any of these, schedule a free inspection. Catching problems early is always cheaper than waiting.`,
      quick: ['Schedule a free inspection','Emergency repair','How long does a roof last?']
    },
    {
      intents: ['lifespan','how long last','life expectancy','how many years','roof age','when to replace','old roof','roof life'],
      response: `Roof lifespan varies significantly by material:\n\n🏠 **3-Tab Shingles** — 15–20 years\n🏠 **Architectural Shingles** — 25–30 years\n🔒 **Impact-Resistant Shingles** — 30–40 years (and insurance discounts in FL)\n⚙️ **Metal Roofing** — 40–70 years\n🧱 **Concrete Tile** — 30–50 years\n🏺 **Clay Tile** — 50–100 years\n🏗️ **TPO Flat Roof** — 15–25 years\n📦 **Mod-Bit Flat** — 10–20 years\n\nFlorida's intense UV, heat cycles, and hurricane season put extra stress on roofing systems. A roof approaching the top of its lifespan should be inspected sooner rather than later — especially before storm season. Want us to take a look?`,
      quick: ['Schedule free inspection','What materials do you install?','Get a rough ballpark estimate']
    },
    {
      intents: ['ventilation','ridge vent','soffit vent','attic vent','airflow','exhaust vent','intake vent','hot attic','attic heat','attic cool','attic air'],
      response: `Proper roof ventilation is critical — especially in Florida's heat:\n\n🌬️ **How it works:** Cool outside air enters through **soffit vents** at the eaves; hot attic air exhausts through **ridge vents** at the peak. This continuous airflow keeps your attic from overheating.\n\n**Why it matters:**\n✅ Extends shingle life — heat is the #1 cause of premature shingle failure\n✅ Reduces AC load and cuts energy bills\n✅ Prevents moisture buildup and mold\n✅ Protects the roof deck from warping and rot\n\n**Signs of poor ventilation:**\n⚠️ Shingles curling or blistering earlier than expected\n⚠️ Attic feels like a sauna in summer\n⚠️ Higher-than-normal energy bills\n⚠️ Mold or mildew smell from attic\n\nWe evaluate ventilation on every inspection — it's often the silent cause behind premature roof failure.`,
      quick: ['Schedule inspection','Signs of roof damage','Get a free estimate']
    },
    {
      intents: ['flashing','chimney flashing','pipe boot','step flashing','counter flashing','valley flashing','penetration','seal around','metal strip','vent flashing'],
      response: `**Flashing** is the metal material (aluminum, galvanized steel, or copper) that seals every joint where your roof meets a wall, pipe, or other structure. It's the single most common source of leaks when done wrong or when it fails.\n\n🔧 **Types we install and repair:**\n• **Step flashing** — where a roof slope meets a vertical wall (dormers, additions)\n• **Counter/cap flashing** — mortared into chimney masonry above step flashing\n• **Valley flashing** — where two roof planes meet and water concentrates\n• **Pipe boots** — rubber/metal collars around plumbing vent stacks\n• **Drip edge** — metal channel along eaves and rakes\n• **Skylight flashing** — integrated kits around skylight frames\n\nMany leaks that seem like shingle failures are actually flashing failures. A flashing repair is often far less expensive than a full section replacement. Want us to inspect yours?`,
      quick: ['Get a free inspection','Emergency repair','Signs of roof damage']
    },
    {
      intents: ['diy','do it myself','do it yourself','install myself','homeowner install','can i fix','self install','fix it myself'],
      response: `We get it — DIY saves money on most home projects. But roofing is one area we strongly caution most homeowners away from:\n\n⚠️ **Safety** — Roof falls are a leading cause of serious injury and death in construction\n⚠️ **Florida permit law** — Most replacements require a permit; unlicensed work can void your homeowner's insurance and cause major issues at resale\n⚠️ **Manufacturer warranty void** — Warranties require installation by certified contractors\n⚠️ **Hidden damage** — Pros know to check for deck rot, ventilation issues, and compromised flashing that a surface install would miss\n⚠️ **Liability** — A DIY roof that leaks can cause tens of thousands in interior damage\n\nFor minor spot repairs — replacing a few shingles or sealing a pipe boot — experienced homeowners can manage carefully. For anything larger, a professional free inspection first is always worth it.`,
      quick: ['Schedule free inspection','What does it cost?','Get a rough ballpark estimate']
    },
    {
      intents: ['reroof','re-roof','overlay','recover','second layer','tear off','tearoff','tear-off','remove old shingles','shingle over'],
      response: `Two options for an aging roof:\n\n**Reroof (Overlay)** — New shingles go over existing ones\n✅ Lower upfront cost, faster, less debris\n❌ Can't inspect the deck, adds weight, shorter lifespan, manufacturer warranties limited\n\n**Tear-Off Replacement** — Everything removed down to bare deck\n✅ Full deck inspection and repair, full manufacturer warranty, longest-lasting result\n❌ Higher cost, more labor\n\n🏛️ **Florida building code** allows only **one shingle overlay**. If your home already has two shingle layers, a full tear-off is required by law.\n\nWe recommend tear-offs in almost all cases — it's the only way to know what's underneath and ensure your new roof performs its full lifespan. We'll advise you honestly during your free estimate.`,
      quick: ['Schedule free estimate','What materials do you install?','How long does a roof last?']
    },
    {
      intents: ['gutter','gutters','downspout','gutter guard','leaf guard','water drainage','fascia board','soffit repair','overflow gutter'],
      response: `Gutters are a critical part of your roofing system — they channel water away from your foundation, siding, and fascia.\n\n🏗️ **What we do:**\n• Seamless aluminum gutter installation\n• Gutter repair and re-sealing\n• Downspout repositioning\n• Fascia board replacement (often needed alongside gutter work)\n\n**Signs your gutters need attention:**\n⚠️ Water pooling or eroding soil near the foundation\n⚠️ Gutters sagging or pulling away from fascia\n⚠️ Peeling paint on siding near gutters\n⚠️ Overflow during normal rain\n⚠️ Granules accumulating in gutters (sign of aging shingles)\n\nWe often bundle gutter work with roof replacements for a complete system. Want to include gutters in your estimate?`,
      quick: ['Get a free estimate','Schedule inspection','What services do you offer?']
    },
    {
      intents: ['contractor','choose contractor','hire roofer','pick roofer','red flag','storm chaser','door to door','scam','bad roofer','deductible waiver','waive deductible'],
      response: `Choosing the right contractor matters as much as the materials. Here's what to look for, and what to watch out for:\n\n✅ **Green flags:**\n• Licensed and insured (verify at **myfloridalicense.com**)\n• Local, established business with verifiable address\n• Written, itemized contract before work starts\n• Pulls permits (required by FL law for most work)\n• Does not demand full payment upfront\n• Manufacturer-certified (Owens Corning, etc.)\n\n🚩 **Red flags:**\n• Out-of-town "storm chasers" showing up right after a hurricane\n• High-pressure tactics to sign immediately\n• Cash-only with no written contract\n• Promises to waive your deductible (*this is insurance fraud*)\n• No verifiable local reviews or physical address\n\nHappy Roof is licensed (#CCC1337380), has local offices in Oldsmar and Pensacola, FL, and pulls every required permit. We're here year-round, not just after the next storm.`,
      quick: ['Verify our license','Schedule free estimate','Contact the team']
    },
  ];

  const FALLBACK = `Hmm, I'm not sure I have a great answer for that specific question! 🤔\n\nThe best next step would be to speak directly with our team:\n\n${HOLIDAY ? '📱 **(813) 595-7663**, text us' : '📞 **(813) 595-7663**, call or text'}\n📧 **info@happyroof.com**\n🕐 Mon–Fri 9am–5pm${HOLIDAY_HOURS}\n\nOr I can send a summary of our chat to the team so they can follow up with you. Want me to do that?`;

  // ── Pricing data (per roofing square = 100 sq ft of roof) ───
  const PRICING = {
    'shingle-standard':  { label: 'Architectural Shingles (Standard)',        rate: 758  },
    'shingle-impact':    { label: 'Impact-Resistant Shingles',                 rate: 898  },
    'shingle-luxury':    { label: 'Luxury / Designer Shingles',                rate: 1298 },
    'metal':             { label: 'Metal Roofing (mid-range)',                  rate: 1215 },
    'tile-standard':     { label: 'Concrete Tile (Standard)',                   rate: 1425 },
    'tile-premium':      { label: 'Concrete Tile (Premium)',                    rate: 1758 },
    'tile-clay':         { label: 'Clay Tile',                                  rate: 2425 },
    'flat-tpo':          { label: 'TPO Flat Roof',                              rate: 1146 },
    'flat-modbit':       { label: 'Modified Bitumen (Mod-Bit) Flat Roof',       rate: 822  },
  };

  // ── State ───────────────────────────────────────────────────
  let open = false;
  let messages = [];
  let awaitingContactInfo = false;
  let pendingAction = null; // 'email' | 'sms'
  let contactStep = 0;
  let tempContact = {};
  let pendingEstimate = null; // null | { step: 'type'|'subtype'|'size', type: '', subtype: '' }
  let qualifyStep = 0; // 0=not started, 1=asked need, 2=asked type, 3=asked zip, 4=done
  let qualifyData = {}; // { need, roofType, zip }

  // ── Helpers ─────────────────────────────────────────────────
  function matchIntent(text) {
    // Padded with spaces so a keyword like ' milton ' only matches the whole word.
    const t = ' ' + text.toLowerCase().replace(/[^a-z0-9 ]/g, ' ') + ' ';
    let weakMatch = null;
    for (const entry of KB) {
      if (entry.unless && entry.unless.some(kw => t.includes(kw))) continue;
      if (entry.intents.some(kw => t.includes(kw))) {
        if (entry.weak) { weakMatch = weakMatch || entry; continue; }
        return entry;
      }
    }
    return weakMatch;
  }

  function formatMessage(text) {
    return text
      .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
      .replace(/\*(.+?)\*/g, '<em>$1</em>')
      .replace(/\n/g, '<br>')
      .split(FL_NOTICE_MARK).join(FL_NOTICE_HTML);
  }

  function timestamp() {
    return new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  }

  function buildSummary() {
    return messages
      .map(m => `[${m.from === 'bot' ? 'Assistant' : 'Visitor'}] ${String(m.raw).split(FL_NOTICE_MARK).join(' [Florida claim notice shown]')}`)
      .join('\n');
  }

  // ── Submit via FormSubmit (same as other site forms) ───────
  function sendSummaryEmail(name, phone, email) {
    const data = {
      _subject: `Chat Summary — ${name || 'Visitor'}`,
      Name: name || 'Not provided',
      Phone: phone || 'Not provided',
      Email: email || 'Not provided',
      Conversation: buildSummary()
    };
    const stPayload = { name: name||'', phone: phone||'', email: email||'', service: 'Chat Lead', notes: buildSummary(), source: 'Website - Chatbot', page: window.location.pathname };
    Promise.allSettled([
      fetch('/api/submit-lead', { method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify(stPayload) }),
      fetch('https://formsubmit.co/ajax/info@happyroof.com', { method:'POST', headers:{'Content-Type':'application/json','Accept':'application/json'}, body:JSON.stringify(data) })
    ]).catch(() => {});
  }

  // ── Render ──────────────────────────────────────────────────
  function render() {
    const list = document.getElementById('hr-chat-messages');
    if (!list) return;
    list.innerHTML = '';

    messages.forEach(m => {
      const wrap = document.createElement('div');
      wrap.style.cssText = `display:flex;flex-direction:column;align-items:${m.from === 'user' ? 'flex-end' : 'flex-start'};margin-bottom:.75rem`;

      const bubble = document.createElement('div');
      bubble.style.cssText = m.from === 'user'
        ? 'background:#E6A817;color:#fff;border-radius:14px 14px 4px 14px;padding:.625rem .875rem;max-width:82%;font-size:.88rem;line-height:1.55'
        : 'background:#2A2A2A;color:#E0E0E0;border-radius:14px 14px 14px 4px;padding:.625rem .875rem;max-width:88%;font-size:.88rem;line-height:1.55;border:1px solid #252525';
      bubble.innerHTML = formatMessage(m.text);
      wrap.appendChild(bubble);

      const ts = document.createElement('span');
      ts.style.cssText = 'font-size:.65rem;color:#444;margin-top:.2rem;padding:0 .25rem';
      ts.textContent = m.time;
      wrap.appendChild(ts);

      list.appendChild(wrap);

      // Quick replies
      if (m.quick && m.quick.length) {
        const qr = document.createElement('div');
        qr.style.cssText = 'display:flex;flex-wrap:wrap;gap:.4rem;margin-top:.35rem;margin-bottom:.35rem';
        m.quick.forEach(q => {
          const btn = document.createElement('button');
          btn.textContent = q;
          btn.style.cssText = 'background:transparent;border:1px solid #2E2E2E;border-radius:100px;color:#F0C040;font-size:.75rem;padding:.3rem .75rem;cursor:pointer;transition:background .15s,border-color .15s;font-family:inherit';
          btn.onmouseenter = () => { btn.style.background='rgba(230,168,23,.1)'; btn.style.borderColor='rgba(230,168,23,.4)'; };
          btn.onmouseleave = () => { btn.style.background='transparent'; btn.style.borderColor='#2E2E2E'; };
          btn.onclick = () => handleQuick(q);
          qr.appendChild(btn);
        });
        list.appendChild(qr);
      }
    });

    list.scrollTop = list.scrollHeight;
  }

  function addMessage(from, text, raw, quick) {
    messages.push({ from, text, raw: raw || text, time: timestamp(), quick: quick || [] });
    render();
  }

  // ── Lead qualification intro flow ──────────────────────────
  function handleQualifyStep(text) {
    const t = text.toLowerCase().trim();

    if (qualifyStep === 1) {
      // They told us what they need
      qualifyData.need = text;
      qualifyStep = 2;
      setTimeout(() => {
        addMessage('bot',
          `Got it — **${text.toLowerCase()}**. What type of roof do you have (or want)?`,
          null,
          ['Shingle', 'Metal', 'Tile', 'Flat / TPO', 'Not sure']
        );
      }, 350);
      return;
    }

    if (qualifyStep === 2) {
      qualifyData.roofType = text;
      qualifyStep = 3;
      setTimeout(() => {
        addMessage('bot',
          `And what's your **zip code**? (So I can confirm we serve your area)`,
          null, []
        );
      }, 350);
      return;
    }

    if (qualifyStep === 3) {
      qualifyData.zip = text;
      qualifyStep = 4; // done — switch to normal chat
      // 33xxx/34xxx: Tampa Bay and the rest of south and central Florida.
      // 325xx: exactly the 56 USPS ZIPs in Escambia, Santa Rosa and Okaloosa
      // counties (Pensacola office). Walton's 32538 and 32550 are left out.
      const inArea = /^(3[34]\d{3}|325(0[1-9]|1[1-46]|2[0-46]|3[013-79]|4[0-24789]|59|6\d|7[0-27-9]|8[038]|91))$/.test(text.replace(/\s/g, ''));
      if (inArea) {
        setTimeout(() => {
          addMessage('bot',
            `Great news — we serve your area! 🎉\n\nBased on what you told me:\n📋 **Need:** ${qualifyData.need}\n🏠 **Roof type:** ${qualifyData.roofType}\n📍 **Zip:** ${qualifyData.zip}\n\nI can help you from here — ask me anything about pricing, materials, warranties, or our process. Or if you're ready:`,
            null,
            ['Get a free estimate', 'Get a rough ballpark estimate', 'How much does a roof cost?', 'Talk to the team']
          );
        }, 400);
      } else {
        setTimeout(() => {
          addMessage('bot',
            `Thanks! I'm not 100% sure if **${text}** is in our service area, but let's find out.\n\n${HOLIDAY ? `📱 Send us a quick text at **(813) 595-7663** and we'll confirm.` : `📞 Give us a quick call at **(813) 595-7663** and we'll confirm right away.`} Or keep chatting — I'm happy to answer any roofing questions in the meantime!`,
            null,
            ['Get a free estimate', `${PHONE_VERB} (813) 595-7663`, 'Ask a question']
          );
        }, 400);
      }
      return;
    }
  }

  // ── Contact collection flow ─────────────────────────────────
  const contactPrompts = [
    { key: 'name',  ask: 'What\'s your name?' },
    { key: 'phone', ask: 'What\'s the best phone number to reach you?' },
    { key: 'email', ask: 'And your email address? (optional — press Enter to skip)' },
  ];

  function startContactFlow(action, claimNotice) {
    pendingAction = action;
    awaitingContactInfo = true;
    contactStep = 0;
    tempContact = {};
    // Started by an insurance/claim message: the first prompt carries the notice.
    const ask = contactPrompts[0].ask + (claimNotice ? FL_NOTICE_MARK : '');
    setTimeout(() => {
      addMessage('bot', ask, ask);
    }, 300);
  }

  function handleContactStep(text) {
    const step = contactPrompts[contactStep];
    if (step.key !== 'email' && !text.trim()) {
      addMessage('bot', 'I need at least your name and phone to connect you with the team. ' + step.ask);
      return;
    }
    tempContact[step.key] = text.trim();
    contactStep++;

    if (contactStep < contactPrompts.length) {
      setTimeout(() => addMessage('bot', contactPrompts[contactStep].ask), 300);
    } else {
      // Done collecting — complete action
      awaitingContactInfo = false;
      if (pendingAction === 'email') {
        setTimeout(() => {
          addMessage('bot', `✅ Done! Your conversation summary has been sent to our team.\n\nWe'll review it and reach out to **${tempContact.name}** at **${tempContact.phone}** shortly — typically within 1 business day.${HOLIDAY_FOLLOWUP}`);
          sendSummaryEmail(tempContact.name, tempContact.phone, tempContact.email);
        }, 400);
      } else if (pendingAction === 'sms') {
        setTimeout(() => {
          addMessage('bot', `✅ Thanks, **${tempContact.name}**! A live team member will text **${tempContact.phone}** as soon as possible during business hours (Mon–Fri 9am–5pm).${HOLIDAY_FOLLOWUP}\n\n${HOLIDAY ? 'For urgent issues, text **(813) 595-7663**.' : 'For urgent issues, please call **(813) 595-7663** directly.'}`);
        }, 400);
      }
      pendingAction = null;
    }
  }

  // ── Pricing estimator flow ──────────────────────────────────
  function startEstimateFlow() {
    pendingEstimate = { step: 'type', type: '', subtype: '' };
    setTimeout(() => {
      addMessage('bot',
        `Sure! Let's get a rough range together. 🏠\n\nFirst — what type of roofing material are you thinking about?`,
        null,
        ['Shingle', 'Metal', 'Tile', 'Flat / TPO']
      );
    }, 350);
  }

  function handleEstimateStep(text) {
    const t = text.toLowerCase().trim();

    if (pendingEstimate.step === 'type') {
      if (t.includes('shingle')) {
        pendingEstimate.step = 'subtype';
        pendingEstimate.type = 'shingle';
        setTimeout(() => {
          addMessage('bot',
            `Got it — shingles. Which grade?\n\n• **Standard** (Architectural) — most popular, 25–30 yr lifespan\n• **Impact Resistant** — stronger against hail, qualifies for FL insurance discounts\n• **Luxury / Designer** — premium look, enhanced durability`,
            null,
            ['Standard Shingles', 'Impact Resistant', 'Luxury / Designer']
          );
        }, 350);
      } else if (t.includes('metal')) {
        pendingEstimate.step = 'size';
        pendingEstimate.type = 'metal';
        pendingEstimate.subtype = 'metal';
        setTimeout(() => {
          addMessage('bot',
            `Metal it is! ⚙️ Metal pricing varies by gauge and finish (mill finish vs painted, exposed vs seamless). I'll use a **mid-range figure of ~$1,215 per square** for the estimate — actual cost can range from ~$1,020 to ~$1,650/sq depending on the system.\n\nAbout how many **square feet is your home** (living area footprint)?`,
            null, []
          );
        }, 350);
      } else if (t.includes('tile')) {
        pendingEstimate.step = 'subtype';
        pendingEstimate.type = 'tile';
        setTimeout(() => {
          addMessage('bot',
            `Tile is a great long-term choice! Which type?\n\n• **Standard Concrete Tile** — durable, 30–50 yr lifespan\n• **Premium Concrete Tile** — enhanced profile and color options\n• **Clay Tile** — highest-end, 50–100 yr lifespan`,
            null,
            ['Standard Concrete Tile', 'Premium Concrete Tile', 'Clay Tile']
          );
        }, 350);
      } else if (t.includes('flat') || t.includes('tpo') || t.includes('mod') || t.includes('commercial')) {
        pendingEstimate.step = 'subtype';
        pendingEstimate.type = 'flat';
        setTimeout(() => {
          addMessage('bot',
            `Flat roof systems — which type?\n\n• **TPO** — most common, heat-welded seams, energy efficient, 15–25 yr\n• **Modified Bitumen (Mod-Bit)** — torch-applied, reliable, 10–20 yr`,
            null,
            ['TPO', 'Modified Bitumen (Mod-Bit)']
          );
        }, 350);
      } else {
        setTimeout(() => {
          addMessage('bot', `Please choose one of the roof types so I can calculate:`, null,
            ['Shingle', 'Metal', 'Tile', 'Flat / TPO']);
        }, 350);
      }
      return;
    }

    if (pendingEstimate.step === 'subtype') {
      if (pendingEstimate.type === 'shingle') {
        if (t.includes('impact')) pendingEstimate.subtype = 'shingle-impact';
        else if (t.includes('luxury') || t.includes('designer')) pendingEstimate.subtype = 'shingle-luxury';
        else pendingEstimate.subtype = 'shingle-standard';
      } else if (pendingEstimate.type === 'tile') {
        if (t.includes('premium')) pendingEstimate.subtype = 'tile-premium';
        else if (t.includes('clay')) pendingEstimate.subtype = 'tile-clay';
        else pendingEstimate.subtype = 'tile-standard';
      } else if (pendingEstimate.type === 'flat') {
        pendingEstimate.subtype = t.includes('mod') ? 'flat-modbit' : 'flat-tpo';
      }
      pendingEstimate.step = 'size';
      setTimeout(() => {
        addMessage('bot', `Perfect! Now — roughly how many **square feet is your home** (just the living area footprint, not roof area)?`, null, []);
      }, 350);
      return;
    }

    if (pendingEstimate.step === 'size') {
      const num = parseFloat(t.replace(/[^0-9.]/g, ''));
      if (!num || num < 200 || num > 50000) {
        setTimeout(() => {
          addMessage('bot', `I need a valid home square footage (e.g. "1,800" or "2400"). What's the approximate size of your home?`, null, []);
        }, 350);
        return;
      }

      // Roof area ≈ home footprint × 1.3 (typical pitch factor)
      const roofSquares = (num * 1.3) / 100;
      const key = pendingEstimate.subtype || 'metal';
      const product = PRICING[key];
      const base = product.rate * roofSquares;

      // Material-specific range multipliers (matches calculator)
      const rangeMult = {
        'shingle-standard': { low: 0.50, high: 1.0 },
        'shingle-impact':   { low: 0.50, high: 1.0 },
        'shingle-luxury':   { low: 0.50, high: 1.0 },
        'metal':            { low: 0.55, high: 1.4 },
        'tile-standard':    { low: 0.67, high: 1.35 },
        'tile-premium':     { low: 0.67, high: 1.35 },
        'tile-clay':        { low: 0.67, high: 1.35 },
        'flat-tpo':         { low: 0.50, high: 0.90 },
        'flat-modbit':      { low: 0.50, high: 0.90 },
      };
      const mult = rangeMult[key] || { low: 0.50, high: 1.0 };
      const lower = Math.round((base * mult.low) / 100) * 100;
      const upper = Math.round((base * mult.high) / 100) * 100;
      const fmt = n => '$' + n.toLocaleString();

      pendingEstimate = null;
      setTimeout(() => {
        addMessage('bot',
          `Here's your rough ballpark estimate:\n\n🏠 **${product.label}**\n📐 ~${num.toLocaleString()} sq ft home\n\n💰 **Estimated range: ${fmt(lower)} – ${fmt(upper)}**\n\n⚠️ *This is a rough range only.* Actual pricing depends on your roof pitch, number of layers, deck condition, flashing work, and other factors — all things we assess during a free in-person or virtual estimate.\n\nWant us to come out and give you an accurate number?`,
          null,
          ['Yes, schedule a free estimate',`${PHONE_VERB} (813) 595-7663`,'Run another estimate']
        );
      }, 500);
      return;
    }
  }

  // ── Handle incoming user message ────────────────────────────
  function handleInput(text) {
    if (!text.trim()) return;
    addMessage('user', text, text);

    // Lead qualification flow. "Just have questions" / "Ask a question" skip it
    // (the skip branch further down was unreachable while this flow was running).
    // So do insurance/claim questions: they get a real answer with the Florida
    // claim notice instead of the qualification questions.
    const claimQuestion = CLAIM_RE.test(text);
    if (claimQuestion && qualifyStep > 0 && qualifyStep < 4) qualifyStep = 4;
    const skipsQualify = /just have questions|ask a question/i.test(text);
    if (qualifyStep > 0 && qualifyStep < 4 && !skipsQualify) {
      handleQualifyStep(text);
      return;
    }

    // Contact collection flow
    if (awaitingContactInfo) {
      handleContactStep(text);
      return;
    }

    // Pricing estimator flow
    if (pendingEstimate) {
      handleEstimateStep(text);
      return;
    }

    const lower = text.toLowerCase();

    // Quick reply routing
    if (lower.includes('just have questions') || lower.includes('ask a question')) {
      qualifyStep = 4; // skip qualification
      setTimeout(() => {
        addMessage('bot',
          `No problem! Ask me anything about roofing — pricing, materials, warranties, our process, or whatever's on your mind. 🏠`,
          null,
          ['How much does a roof cost?', 'What services do you offer?', 'What brands do you use?', 'Emergency repair']
        );
      }, 350);
      return;
    }
    if (lower.includes('go to referral')) {
      setTimeout(() => {
        addMessage('bot', 'Heading to the Referral Program page!');
        setTimeout(() => window.location.href = 'referrals.html', 800);
      }, 300);
      return;
    }
    if (lower.includes('see gonano') || lower.includes('gonano details') || lower.includes('gonano page') || lower.includes('learn about gonano') || lower.includes('more about gonano')) {
      setTimeout(() => {
        addMessage('bot', 'Heading to the GoNano page. See you there!');
        setTimeout(() => window.location.href = '/gonano', 800);
      }, 300);
      return;
    }
    const wantsText = lower === 'text us' || lower === 'text us now' || lower.startsWith('text (813)');
    if (wantsText || lower.includes('call (813)') || lower.includes('call us now') || lower.includes('call us')) {
      // While closed, asking to call opens texting too (no one is answering live).
      const viaText = wantsText || HOLIDAY;
      setTimeout(() => {
        addMessage('bot', viaText ? 'Opening your messages app. Text us at **(813) 595-7663**.' : 'Connecting you now!');
        setTimeout(() => window.location.href = viaText ? 'sms:+18135957663' : 'tel:8135957663', 600);
      }, 300);
      return;
    }

    // Pricing estimator trigger
    if (lower.includes('rough ballpark') || lower.includes('ballpark estimate') || lower.includes('run another estimate') || lower.includes('get a rough')) {
      startEstimateFlow();
      return;
    }

    // Special intents
    if (lower.includes('send summary') || lower.includes('notify team') || lower.includes('email summary') || lower.includes('yes, send')) {
      startContactFlow('email', claimQuestion);
      return;
    }
    if (lower.includes('live operator') || lower.includes('request live') || lower.includes('text me') || lower.includes('text operator')) {
      startContactFlow('sms', claimQuestion);
      return;
    }
    if (lower.includes('talk to the team') || lower.includes('contact me') || lower.includes('yes, contact') || lower.includes('reach out') || lower.includes('schedule a free estimate') || lower.includes('yes, schedule')) {
      startContactFlow('email', claimQuestion);
      return;
    }

    // KB match. Any answer to an insurance/claim question carries the Florida
    // notice, even when an earlier entry (estimate, emergency, warranty...)
    // is the one that answers it.
    const match = matchIntent(text);
    const withNotice = (r) => (claimQuestion && r.indexOf(FL_NOTICE_MARK) === -1 ? r + FL_NOTICE_MARK : r);
    if (match) {
      if (match.response === '_send_summary_') {
        startContactFlow('email', claimQuestion);
      } else {
        const reply = withNotice(match.response);
        setTimeout(() => addMessage('bot', reply, reply, match.quick), 420);
      }
    } else {
      const reply = withNotice(FALLBACK);
      setTimeout(() => addMessage('bot', reply, reply, ['Send summary to team',`${PHONE_VERB} (813) 595-7663`,'Keep chatting']), 420);
    }
  }

  function handleQuick(text) {
    handleInput(text);
  }

  // ── Toggle open/close ───────────────────────────────────────
  function toggleChat() {
    open = !open;
    const win = document.getElementById('hr-chat-window');
    const fab = document.getElementById('hr-chat-fab');
    const badge = document.getElementById('hr-chat-badge');
    win.style.display = open ? 'flex' : 'none';
    fab.innerHTML = open
      ? `<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><path d="M18 6 6 18M6 6l12 12"/></svg>`
      : `<svg width="22" height="22" viewBox="0 0 24 24" fill="none"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/></svg>`;
    if (badge) badge.style.display = 'none';
    if (open) {
      setTimeout(() => {
        const inp = document.getElementById('hr-chat-input');
        if (inp) inp.focus();
        render();
      }, 100);
    }
  }

  // ── Build DOM ───────────────────────────────────────────────
  function init() {
    // Container
    const wrap = document.createElement('div');
    wrap.id = 'hr-chat-wrap';
    wrap.style.cssText = 'position:fixed;bottom:1.5rem;right:1.5rem;z-index:9999;display:flex;flex-direction:column;align-items:flex-end;gap:.75rem;font-family:"Inter",sans-serif';

    // Chat window
    const win = document.createElement('div');
    win.id = 'hr-chat-window';
    win.style.cssText = [
      'display:none;flex-direction:column',
      'width:360px;max-width:calc(100vw - 2rem)',
      'height:520px;max-height:calc(100vh - 120px)',
      'background:#1A1A1A;border:1px solid #222;border-radius:20px',
      'box-shadow:0 32px 80px -12px rgba(0,0,0,.55),0 8px 24px -8px rgba(0,0,0,.4)',
      'overflow:hidden'
    ].join(';');

    // Header
    const header = document.createElement('div');
    header.style.cssText = 'background:#111;border-bottom:1px solid #1E1E1E;padding:.875rem 1rem;display:flex;align-items:center;gap:.75rem;flex-shrink:0';
    header.innerHTML = `
      <div style="width:36px;height:36px;border-radius:50%;background:linear-gradient(135deg,#F0C040,#E6A817);display:flex;align-items:center;justify-content:center;flex-shrink:0">
        <svg width="18" height="18" viewBox="0 0 20 20" fill="none"><circle cx="10" cy="10" r="8.5" stroke="white" stroke-width="1.5"/><circle cx="7" cy="7.5" r="1" fill="white"/><circle cx="13" cy="7.5" r="1" fill="white"/><path d="M6.5 12c1 3 6 3 7 0" stroke="white" stroke-width="1.5" stroke-linecap="round"/></svg>
      </div>
      <div style="flex:1;min-width:0">
        <p style="font-family:'Barlow Condensed',sans-serif;font-weight:800;font-size:1rem;color:#F7F7F7;letter-spacing:.01em;line-height:1.1">Happy Roof Assistant</p>
        <p style="font-size:.72rem;color:#3B9FD9;margin-top:.05rem">● Online · Typically replies instantly</p>
      </div>
      <button onclick="document.getElementById('hr-chat-window').style.display='none';document.getElementById('hr-chat-fab').innerHTML='<svg width=\\'22\\' height=\\'22\\' viewBox=\\'0 0 24 24\\' fill=\\'none\\'><path d=\\'M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z\\' stroke=\\'currentColor\\' stroke-width=\\'2\\' stroke-linejoin=\\'round\\'/></svg>'" style="background:transparent;border:none;cursor:pointer;color:#555;padding:.25rem;border-radius:6px;display:flex;align-items:center;transition:color .15s" onmouseenter="this.style.color='#F7F7F7'" onmouseleave="this.style.color='#555'">
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><path d="M18 6 6 18M6 6l12 12"/></svg>
      </button>`;
    win.appendChild(header);

    // Messages area
    const msgs = document.createElement('div');
    msgs.id = 'hr-chat-messages';
    msgs.style.cssText = 'flex:1;overflow-y:auto;padding:1rem;scroll-behavior:smooth';
    // Scrollbar styling
    msgs.style.scrollbarWidth = 'thin';
    msgs.style.scrollbarColor = '#2A2A2A transparent';
    win.appendChild(msgs);

    // Input area
    const inputWrap = document.createElement('div');
    inputWrap.style.cssText = 'padding:.75rem;border-top:1px solid #2A2A2A;display:flex;gap:.5rem;flex-shrink:0;background:#1A1A1A';

    const inp = document.createElement('input');
    inp.id = 'hr-chat-input';
    inp.type = 'text';
    inp.placeholder = 'Ask about roofing…';
    inp.style.cssText = 'flex:1;background:#2A2A2A;border:1px solid #252525;border-radius:10px;padding:.6rem .875rem;color:#F7F7F7;font-size:.875rem;font-family:inherit;outline:none;transition:border-color .18s;min-width:0';
    inp.onfocus = () => inp.style.borderColor = 'rgba(230,168,23,.5)';
    inp.onblur = () => inp.style.borderColor = '#252525';
    inp.onkeydown = e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); sendMsg(); } };

    const sendBtn = document.createElement('button');
    sendBtn.style.cssText = 'background:#E6A817;border:none;border-radius:10px;width:38px;height:38px;display:flex;align-items:center;justify-content:center;cursor:pointer;flex-shrink:0;transition:background .18s,transform .15s';
    sendBtn.innerHTML = `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="white" stroke-width="2.5"><path d="M5 12h14"/><path d="m12 5 7 7-7 7"/></svg>`;
    sendBtn.onmouseenter = () => { sendBtn.style.background='#2D8CC4'; sendBtn.style.transform='scale(1.06)'; };
    sendBtn.onmouseleave = () => { sendBtn.style.background='#E6A817'; sendBtn.style.transform='scale(1)'; };
    sendBtn.onclick = sendMsg;

    inputWrap.appendChild(inp);
    inputWrap.appendChild(sendBtn);
    win.appendChild(inputWrap);
    wrap.appendChild(win);

    // FAB button
    const fab = document.createElement('button');
    fab.id = 'hr-chat-fab';
    fab.onclick = toggleChat;
    fab.style.cssText = [
      'width:56px;height:56px;border-radius:50%;border:none;cursor:pointer',
      'background:linear-gradient(135deg,#F0C040,#E6A817)',
      'color:white;display:flex;align-items:center;justify-content:center',
      'box-shadow:0 8px 28px -4px rgba(230,168,23,.6),0 4px 12px -4px rgba(0,0,0,.4)',
      'transition:transform .2s cubic-bezier(.34,1.56,.64,1),box-shadow .2s',
      'position:relative'
    ].join(';');
    fab.innerHTML = `<svg width="22" height="22" viewBox="0 0 24 24" fill="none"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/></svg>`;
    fab.onmouseenter = () => { fab.style.transform='scale(1.08)'; fab.style.boxShadow='0 12px 36px -4px rgba(230,168,23,.7),0 4px 12px -4px rgba(0,0,0,.4)'; };
    fab.onmouseleave = () => { fab.style.transform='scale(1)'; fab.style.boxShadow='0 8px 28px -4px rgba(230,168,23,.6),0 4px 12px -4px rgba(0,0,0,.4)'; };

    // Notification badge
    const badge = document.createElement('span');
    badge.id = 'hr-chat-badge';
    badge.style.cssText = 'position:absolute;top:-4px;right:-4px;width:18px;height:18px;background:#3B9FD9;border-radius:50%;border:2px solid #1A1A1A;display:flex;align-items:center;justify-content:center;font-size:.6rem;font-weight:700;color:#1A1A1A';
    badge.textContent = '1';
    fab.appendChild(badge);
    wrap.appendChild(fab);

    document.body.appendChild(wrap);

    // Initial greeting — start qualification flow
    setTimeout(() => {
      qualifyStep = 1;
      addMessage('bot',
        `Hey there! 👋 I'm the Happy Roof assistant.\n\nTo point you in the right direction — what brings you here today?`,
        null,
        ['I need a new roof', 'Roof repair', 'Storm damage', 'Free inspection', 'Just have questions']
      );
    }, 800);

    // Scroll-trigger prompt bubble
    initPromptBubble();
  }

  // ── Scroll-trigger prompt bubble ────────────────────────────
  // Fires once at 50% scroll depth on first visit, offers 4 quick paths.
  // Dismissal persists in localStorage. Not shown on /contact or password-gated pages.
  function initPromptBubble() {
    try {
      // Skip on pages where a prompt would overlap a form or be redundant
      const path = window.location.pathname;
      if (/^\/contact/.test(path)) return;

      // Respect persistent dismissal
      let dismissed = false;
      try { dismissed = localStorage.getItem('hr-chat-prompt-dismissed') === '1'; } catch (e) {}
      if (dismissed) return;

      // Build the bubble
      const prompt = document.createElement('div');
      prompt.id = 'hr-chat-prompt';
      prompt.style.cssText = [
        'position:fixed',
        'bottom:6.5rem',
        'right:1.5rem',
        'z-index:9998',
        'display:none',
        'background:#1A1A1A',
        'color:#fff',
        'padding:1rem 1.1rem .9rem',
        'border-radius:14px',
        'width:300px',
        'max-width:calc(100vw - 3rem)',
        'box-shadow:0 14px 40px -6px rgba(0,0,0,.5),0 4px 12px -4px rgba(0,0,0,.3)',
        'border:1px solid rgba(230,168,23,.28)',
        'font-family:"Inter",sans-serif',
        'opacity:0',
        'transform:translateY(16px) scale(.96)',
        'transition:opacity .35s cubic-bezier(.2,.9,.3,1),transform .35s cubic-bezier(.2,.9,.3,1)'
      ].join(';');
      prompt.innerHTML = [
        '<button id="hr-chat-prompt-close" aria-label="Dismiss" style="position:absolute;top:.35rem;right:.5rem;background:transparent;border:none;color:rgba(255,255,255,.4);cursor:pointer;padding:.25rem .45rem;font-size:1.05rem;line-height:1;border-radius:4px;transition:color .15s" onmouseenter="this.style.color=\'#fff\'" onmouseleave="this.style.color=\'rgba(255,255,255,.4)\'">✕</button>',
        '<p style="font-family:\'Barlow Condensed\',sans-serif;font-weight:800;font-size:1.02rem;margin:0 0 .15rem;color:#fff;letter-spacing:.01em">QUICK QUESTION?</p>',
        '<p style="font-size:.78rem;margin:0 0 .75rem;color:rgba(255,255,255,.62);line-height:1.4">Pick what we can help with:</p>',
        '<div style="display:flex;flex-direction:column;gap:.4rem">',
          '<button data-hr-prompt="pricing" class="hr-prompt-btn">💰 &nbsp;Interested in pricing?</button>',
          '<button data-hr-prompt="inspection" class="hr-prompt-btn">🔎 &nbsp;Want a free inspection?</button>',
          '<button data-hr-prompt="financing" class="hr-prompt-btn">💳 &nbsp;Learn more about financing?</button>',
          '<button data-hr-prompt="gonano" class="hr-prompt-btn">✨ &nbsp;Heard about roof rejuvenation?</button>',
        '</div>'
      ].join('');
      document.body.appendChild(prompt);

      // Button + animation styles
      const s = document.createElement('style');
      s.textContent = [
        '.hr-prompt-btn{width:100%;background:rgba(255,255,255,.055);border:1px solid rgba(255,255,255,.1);color:#f5f5f5;padding:.6rem .8rem;border-radius:9px;font-family:"Inter",sans-serif;font-size:.82rem;font-weight:500;text-align:left;cursor:pointer;transition:background .15s,border-color .15s,color .15s,transform .1s}',
        '.hr-prompt-btn:hover{background:rgba(230,168,23,.16);border-color:rgba(230,168,23,.55);color:#F0C040}',
        '.hr-prompt-btn:active{transform:translateY(1px)}',
        '.hr-prompt-btn:focus-visible{outline:2px solid #E6A817;outline-offset:2px}',
        '@media (max-width:640px){#hr-chat-prompt{bottom:5.5rem;right:.75rem;width:calc(100vw - 1.5rem);max-width:300px}}',
        '@media (prefers-reduced-motion:reduce){#hr-chat-prompt{transition:opacity .01s!important}}',
      ].join('\n');
      document.head.appendChild(s);

      // Show once at 50% scroll depth (also hide if chat is open or already shown)
      let shown = false;
      function showPrompt() {
        if (shown || open) return;
        shown = true;
        prompt.style.display = 'block';
        // force reflow then animate in
        requestAnimationFrame(() => {
          prompt.style.opacity = '1';
          prompt.style.transform = 'translateY(0) scale(1)';
        });
      }
      function hidePrompt(dismissForever) {
        prompt.style.opacity = '0';
        prompt.style.transform = 'translateY(16px) scale(.96)';
        setTimeout(() => { prompt.style.display = 'none'; }, 350);
        if (dismissForever) {
          try { localStorage.setItem('hr-chat-prompt-dismissed', '1'); } catch (e) {}
        }
      }

      // Scroll depth trigger
      let ticking = false;
      function onScroll() {
        if (ticking) return;
        ticking = true;
        requestAnimationFrame(() => {
          ticking = false;
          const scrollable = Math.max(1, document.documentElement.scrollHeight - window.innerHeight);
          const depth = window.scrollY / scrollable;
          if (depth >= 0.5) {
            showPrompt();
            window.removeEventListener('scroll', onScroll);
          }
        });
      }
      window.addEventListener('scroll', onScroll, { passive: true });

      // Close button — dismiss forever
      prompt.querySelector('#hr-chat-prompt-close').addEventListener('click', () => {
        hidePrompt(true);
      });

      // Option buttons
      prompt.querySelectorAll('.hr-prompt-btn').forEach((btn) => {
        btn.addEventListener('click', () => {
          const action = btn.getAttribute('data-hr-prompt');
          hidePrompt(true); // dismiss forever once engaged
          if (action === 'pricing') {
            // Open the chat and send the pricing question into the existing flow
            if (!open) toggleChat();
            setTimeout(() => {
              qualifyStep = 4; // skip the qualification flow
              handleInput('How much does a roof cost?');
            }, 250);
          } else if (action === 'inspection') {
            window.location.href = '/contact';
          } else if (action === 'financing') {
            window.location.href = '/finance';
          } else if (action === 'gonano') {
            window.location.href = '/gonano';
          }
        });
      });
    } catch (e) {
      // Silently fail — chat should still work even if prompt bubble breaks
      console.warn('[hr-chat] prompt bubble init failed:', e);
    }
  }

  function sendMsg() {
    const inp = document.getElementById('hr-chat-input');
    if (!inp) return;
    const text = inp.value.trim();
    if (!text) return;
    inp.value = '';
    handleInput(text);
  }

  // ── Global mobile CSS fixes ─────────────────────────────────
  function injectMobileCSS() {
    const s = document.createElement('style');
    s.textContent = `
      /* Prevent horizontal scroll on all pages */
      html, body { max-width:100%; overflow-x:hidden; }

      /* Smooth scroll on mobile */
      html { -webkit-overflow-scrolling:touch; }

      /* Ensure tap targets are large enough (mobile only) */
      @media (max-width:767px) {
        .nav-link { min-height:44px; display:inline-flex; align-items:center; }
        #mobile-menu a { min-height:48px; display:flex; align-items:center; }
        /* Improve form usability on mobile — prevent zoom on focus (iOS) */
        input, select, textarea { font-size:16px !important; }
      }

      /* The chat container spans the screen on small phones (below), so only its
         children (the round button and the open window) take taps; whatever
         sits behind the empty part stays tappable. */
      #hr-chat-wrap { pointer-events:none; }
      #hr-chat-wrap > * { pointer-events:auto; }

      /* Chat window full-width on small screens */
      @media (max-width:420px) {
        #hr-chat-wrap { right:.75rem; left:.75rem; }
        #hr-chat-window { width:100% !important; }
      }

      /* Mobile sticky bar safe-area support (notch phones) */
      #hr-mobile-bar { padding-bottom:calc(.9rem + env(safe-area-inset-bottom)); }

      /* Theme color (shown in browser chrome on mobile) */
    `;
    // Add theme-color meta if not already present
    if (!document.querySelector('meta[name="theme-color"]')) {
      const m = document.createElement('meta');
      m.name = 'theme-color';
      m.content = '#1A1A1A';
      document.head.appendChild(m);
    }
    document.head.appendChild(s);
  }

  // ── Mobile sticky CTA bar ───────────────────────────────────
  function initMobileBar() {
    const bar = document.createElement('div');
    bar.id = 'hr-mobile-bar';
    bar.style.cssText = [
      'display:none;position:fixed;bottom:0;left:0;right:0;z-index:9998',
      'background:#1A1A1A;border-top:1px solid #222',
      'padding:.6rem 1rem .9rem',
      'grid-template-columns:1fr 1fr;gap:.6rem',
      'box-shadow:0 -8px 32px -8px rgba(0,0,0,.4)'
    ].join(';');
    bar.innerHTML = `
      <a href="tel:8135957663" style="display:flex;align-items:center;justify-content:center;gap:.45rem;padding:.75rem;background:#2A2A2A;border:1px solid #222;border-radius:10px;color:#3B9FD9;font-family:'Barlow Condensed',sans-serif;font-weight:800;font-size:1rem;letter-spacing:.03em;text-decoration:none">
        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07A19.5 19.5 0 0 1 4.69 12 19.79 19.79 0 0 1 1.61 3.18 2 2 0 0 1 3.58 1h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L7.91 8.96a16 16 0 0 0 6.13 6.13l.82-.82a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7A2 2 0 0 1 22 16.92z"/></svg>
        Call Us
      </a>
      <a href="contact.html" style="display:flex;align-items:center;justify-content:center;gap:.45rem;padding:.75rem;background:#E6A817;border-radius:10px;color:#fff;font-family:'Barlow Condensed',sans-serif;font-weight:800;font-size:1rem;letter-spacing:.03em;text-decoration:none;box-shadow:0 4px 16px -4px rgba(230,168,23,.55)">
        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><path d="M9 11l3 3L22 4"/><path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11"/></svg>
        Free Estimate
      </a>`;

    document.body.appendChild(bar);

    // Show only on mobile
    function applyBar() {
      const isMobile = window.innerWidth < 768;
      bar.style.display = isMobile ? 'grid' : 'none';
      // Add bottom padding to body so content isn't hidden behind bar
      document.body.style.paddingBottom = isMobile ? '80px' : '';
      // Offset chat widget above bar on mobile
      const chatWrap = document.getElementById('hr-chat-wrap');
      if (chatWrap) chatWrap.style.bottom = isMobile ? '5.5rem' : '1.5rem';
    }

    applyBar();
    window.addEventListener('resize', applyBar);
  }

  // ── Boot ────────────────────────────────────────────────────
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => { injectMobileCSS(); init(); initMobileBar(); });
  } else {
    injectMobileCSS(); init(); initMobileBar();
  }

})();

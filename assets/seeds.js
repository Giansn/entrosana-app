/* Die Checklisten, aus denen ein Projekt entsteht. Eine Kopie je Besucher;
   geändert wird hier, nicht in den Kopien.

   Jede Liste endet mit dem Schritt, der sie aus dem Browser herausführt: an
   wen sie in der eigenen Organisation geht, und wie entrosana erreichbar ist
   (info@entrosana.com oder das Formular auf entrosana.app/request).

   Abschnitt «hub» (2026-09-10): die drei Vorhaben des Hubs selbst, die jedes Brett
   einmal vorgeschlagen bekommt (app.js ensureStarter); steht zuerst, damit der Dialog
   «New project» sie zuerst zeigt. Die Karten auf /contribute zeigen seit 2026-12-01 hub/004–006 (eigene Sprache, Modul, Anfrage; vorher hub/001–003).
   Ohne diesen Schritt bleibt eine Checkliste eine Übung. */
window.__seeds = {
 "hub/004": {
  "section": "hub",
  "title": "Add your own language",
  "who": "any language you read and write well: the platform's screens, its mails, then the docs",
  "steps": [
   {
    "t": "Ask whether someone already works on it",
    "n": "English is the source; German is there already, Spanish is in preparation.",
    "i": "Send a request on entrosana.app/request, kind «Something else», naming the language. Two people translating the same screens is work done twice."
   },
   {
    "t": "Get the worksheet",
    "n": "One table with all texts of the pages and mails: where each one stands and, where space is tight, how long it may be.",
    "i": "The team sends it in reply to your request. Write only in the column «translation»; everything else stays as it is."
   },
   {
    "t": "Settle the key terms first",
    "n": "Module, contributor, area, record trail: one word each, kept everywhere.",
    "i": "The glossary with the German and Spanish choices comes with the worksheet. Decide the form of address once (formal or informal) and tell the team which one you chose."
   },
   {
    "t": "Translate the screens and the mails",
    "n": "What every visitor sees: menus, buttons, forms, and the mails the platform sends.",
    "i": "Keep placeholders such as {name} and markup such as <b> exactly as they are. A text longer than its limit gets shortened, not squeezed."
   },
   {
    "t": "Translate the docs",
    "n": "Get started first, then How to, then the rest.",
    "i": "Translate the headings too, but keep each one in its place: the «On this page» line is built from them. API calls and field names stay in English."
   },
   {
    "t": "Have a native reader check it",
    "n": "Someone who did not translate reads the screens aloud.",
    "i": "What makes the reader stumble gets changed, not explained."
   },
   {
    "t": "Send it back and check the test version",
    "n": "Reply to the team's mail with the filled worksheet attached.",
    "i": "The team builds a test version with your language and sends you the link. The language goes live once you have checked it. Questions through entrosana.app/request."
   }
  ]
 },
 "hub/005": {
  "section": "hub",
  "title": "Work out a module",
  "who": "teaching material you use or want to build, made ready for the catalogue",
  "steps": [
   {
    "t": "Start from a lesson that worked",
    "n": "Something you ran with a group, or want to run.",
    "i": "Write in a few sentences what happened, who took part and what the learners did themselves. A module grows from practice, not from a blank page."
   },
   {
    "t": "Look through the catalogue",
    "n": "A module close to yours may exist already.",
    "i": "Open Modules on entrosana.app. If one is close, join it instead of starting a second: request kind «Contribute to a module»."
   },
   {
    "t": "Choose the area",
    "n": "Nature, social or technical; «other» if it fits none.",
    "i": "The area decides the tab the module appears under on the Modules page."
   },
   {
    "t": "Write the title and the text",
    "n": "A title of 3 to 160 characters, a text of up to 4000.",
    "i": "Say what learners do, for which age, how long it takes and what is needed. A teacher who has never met you should be able to run it from your text."
   },
   {
    "t": "Collect the files",
    "n": "Worksheets, slides, photos of the setup, as links.",
    "i": "In the proposal you link your files instead of attaching them. You can keep them on your account page, under Documents; anyone with the link can open what you make public. Nothing personal about children, no faces of pupils."
   },
   {
    "t": "Let someone else run it",
    "n": "A colleague follows the material as written.",
    "i": "What they had to ask you is what the material is missing. Add it to the text or the files."
   },
   {
    "t": "Send the proposal",
    "n": "On entrosana.app/contribute/submit; the text goes into the field «Proposal».",
    "i": "What is published is under the AGPL-3.0 and under your name; send only what you hold the rights to. The status page shows where your proposal stands and the reason for the last decision."
   },
   {
    "t": "Apply as contributor",
    "n": "For your module to be published, you need contributor standing.",
    "i": "Apply on your account page. Once the module is published you edit it yourself and can add further contributors."
   }
  ]
 },
 "hub/006": {
  "section": "hub",
  "title": "Prepare a request",
  "who": "for a school or organisation that needs a module, a tool or a service",
  "steps": [
   {
    "t": "Describe the situation",
    "n": "Who you are, how many people it concerns, how it runs today.",
    "i": "Write it as you would to a colleague from another school. No names of children."
   },
   {
    "t": "Say what you want to reach",
    "n": "The change you would notice after three months.",
    "i": "One or two sentences. «The class plans the school garden itself» says more than «more participation»."
   },
   {
    "t": "Name what stands in the way",
    "n": "Time, money, rules, skills or tools.",
    "i": "Be specific: the obstacle often decides whether the answer is a module, a tool or a service."
   },
   {
    "t": "Choose what you ask for",
    "n": "A module, a subject, a tool, a service, or something else.",
    "i": "The request form lists these kinds. If you are unsure, choose «Something else»; the team sorts it."
   },
   {
    "t": "Agree inside your organisation",
    "n": "Who decides, and who is the contact.",
    "i": "Show the draft to the person who has to agree before you send it. The answer goes to the address you give."
   },
   {
    "t": "Send the request",
    "n": "On entrosana.app/request.",
    "i": "Name, e-mail, organisation, the kind, and your text from the steps above. By phone: 077 529 73 01."
   }
  ]
 },
 "tools/000": {
  "section": "tools",
  "title": "Set up an auditable back-office",
  "who": "for administrative responsibilities and process efficiency",
  "steps": [
   {
    "t": "Describe the process you want to hand over",
    "n": "In your own words, the way you would explain it to a new colleague."
   },
   {
    "t": "Pick the first routine",
    "n": "One only: bookings, a payroll run, or document filing."
   },
   {
    "t": "Define what a correct result looks like",
    "n": "Written down before the first run, not after it."
   },
   {
    "t": "Decide who reviews, and when",
    "n": "A named person and a point in the process where they look."
   },
   {
    "t": "Run it once by hand and keep the record",
    "n": "The manual run is the reference the machine is measured against."
   },
   {
    "t": "Name who owns it once it runs",
    "n": "One person in your organisation and a deputy. A routine without an owner drifts back to where it came from."
   },
   {
    "t": "Tell entrosana where you stand",
    "n": "Tell us on the form at entrosana.app/request which steps are done and where you are stuck. A person decides what we answer. This checklist stays in your browser; we do not see it."
   }
  ]
 },
 "tools/001": {
  "section": "tools",
  "title": "Prepare a payroll run",
  "who": "for payroll runs",
  "steps": [
   {
    "t": "List everyone the run covers",
    "n": "Including the ones who joined or left mid-month."
   },
   {
    "t": "Collect what changed since last month",
    "n": "Hours, absences, one-off payments."
   },
   {
    "t": "Name the source for every figure",
    "n": "A figure without a source cannot be checked."
   },
   {
    "t": "Agree who signs the run off",
    "n": "One person, before the payment date."
   },
   {
    "t": "Agree the correction path before you pay",
    "n": "Who is told, and by when, if a figure turns out wrong afterwards."
   },
   {
    "t": "Tell the people it covers where to ask",
    "n": "One address inside your organisation, printed on the statement itself."
   }
  ]
 },
 "tools/002": {
  "section": "tools",
  "title": "Ask for a second opinion",
  "who": "for second opinions that show their work",
  "steps": [
   {
    "t": "State the decision you already lean towards",
    "n": "So the review can disagree with something concrete."
   },
   {
    "t": "Write down what would change your mind",
    "n": "Before you read the answer."
   },
   {
    "t": "Attach the numbers the decision rests on",
    "n": "With their source."
   },
   {
    "t": "Choose who gives the opinion",
    "n": "Someone in your organisation who was not part of the decision, or entrosana, through the form at entrosana.app/request."
   },
   {
    "t": "Set the date the answer is due",
    "n": "A review without a date arrives after the decision."
   },
   {
    "t": "Record what the review actually said",
    "n": "Including the parts you did not follow."
   }
  ]
 },
 "modules/000": {
  "section": "modules",
  "title": "Plan a module for your group",
  "who": "social work driven · social skills · community building",
  "steps": [
   {
    "t": "Choose the area",
    "n": "Social, nature-based or technical, or say which parts of each."
   },
   {
    "t": "Describe the group",
    "n": "Age, size, and anything about the group that changes how the day has to run. Nothing about individual children."
   },
   {
    "t": "Say what they should be able to do afterwards",
    "n": "One sentence. It decides everything else in the plan."
   },
   {
    "t": "Fix the place and what it needs",
    "n": "Room or forest, travel, materials, and who supplies them."
   },
   {
    "t": "Set the dates and the person leading",
    "n": "A named lead, so the module has someone answerable for it."
   },
   {
    "t": "Get a written yes inside your school",
    "n": "From the Schulleitung, or whoever holds the budget. A yes in the corridor is not one."
   },
   {
    "t": "Send the plan to entrosana",
    "n": "On the form at entrosana.app/request. Say the age group, the dates, and what you want us to bring."
   }
  ]
 },
 "modules/001": {
  "section": "modules",
  "title": "Take a group outdoors",
  "who": "nature driven · ecology · outdoor learning",
  "steps": [
   {
    "t": "Pick the place and walk it first",
    "n": "Once, before the group ever sees it."
   },
   {
    "t": "Write down the weather you would cancel in",
    "n": "Decided in advance, not on the morning."
   },
   {
    "t": "Check the ratio and the insurance",
    "n": "Adults per child as your canton asks for, and who is covered on the way there and back."
   },
   {
    "t": "List what each person carries",
    "n": "Short enough that a parent can read it in one go."
   },
   {
    "t": "Name who holds the first-aid kit",
    "n": "A person, not a rucksack."
   },
   {
    "t": "Write to the parents and set a date for the reply",
    "n": "One page, one address to answer to, one date after which you follow up by phone."
   },
   {
    "t": "Agree the call chain for the day",
    "n": "Who rings whom, in which order, with the school number on paper as well as in a phone."
   }
  ]
 },
 "modules/002": {
  "section": "modules",
  "title": "Teach how a machine actually works",
  "who": "code · computing · data",
  "steps": [
   {
    "t": "Choose one machine the group already uses",
    "n": "The one in their pocket usually works."
   },
   {
    "t": "Find the point where it decides something",
    "n": "That point is the lesson."
   },
   {
    "t": "Agree the device rules with your school",
    "n": "What may be used in the room, and what happens to the data on it. That is settled with the person responsible for IT, not in the lesson."
   },
   {
    "t": "Make the decision visible without code",
    "n": "Paper, cards, a whiteboard."
   },
   {
    "t": "Let them change the input and watch it turn",
    "n": "The turn is what they remember."
   },
   {
    "t": "Ask entrosana for the material",
    "n": "On the form at entrosana.app/request. Say the age group and how long you have. You get material with which you can repeat the lesson without us."
   }
  ]
 }
};

"use strict";

const lang = document.documentElement.lang;
const paths = document.body.dataset;
const by = (root, query) => root.querySelector(query);
const all = (root, query) => [...root.querySelectorAll(query)];
const safeStorage = {
  get(key) {
    try { return localStorage.getItem("ku-bsds:" + key); } catch { return null; }
  },
  set(key, value) {
    try { localStorage.setItem("ku-bsds:" + key, value); } catch { /* Private browser storage. */ }
  },
};
const readJSON = (url) => fetch(url).then((response) => {
  if (!response.ok) throw new Error("HTTP " + response.status);
  return response.json();
});
let labelsPromise;
const labels = () => labelsPromise ||= readJSON(paths.locale);
let recordsPromise;
const baseline = () => recordsPromise ||= readJSON(paths.data + "curriculum.json");
const money = new Intl.NumberFormat(lang, { maximumFractionDigits: 2 });
const clean = (text) => String(text ?? "").normalize("NFKC").toLocaleLowerCase()
  .replace(/[\u064b-\u065f\u0670\u0640\u200c\u200d]/gu, "")
  .replace(/[يى]/gu, "ی").replace(/ك/gu, "ک")
  .replace(/[\u0660-\u0669\u06f0-\u06f9]/gu, (digit) => String(digit.charCodeAt(0) & 15))
  .replace(/[-‐‑–—]/gu, " ").replace(/\s+/gu, " ").trim();

function element(tag, text, attrs = {}) {
  const node = document.createElement(tag);
  if (text != null) node.textContent = text;
  for (const [name, value] of Object.entries(attrs)) node.setAttribute(name, value);
  return node;
}

function activateMenus() {
  const menus = all(document, ".navigation .nav-menu, .mobile-nav");
  function close(menu, focus = false) {
    menu.open = false;
    if (focus) by(menu, "summary").focus();
  }
  menus.forEach((menu) => menu.addEventListener("toggle", () => {
    if (menu.open) menus.filter((other) => other !== menu).forEach((other) => close(other));
  }));
  document.addEventListener("pointerdown", (event) => {
    menus.filter((menu) => menu.open && !menu.contains(event.target)).forEach((menu) => close(menu));
  });
  document.addEventListener("keydown", (event) => {
    if (event.key !== "Escape") return;
    const open = menus.find((menu) => menu.open);
    if (open) close(open, true);
  });
}

function activateFilters() {
  all(document, "[data-filter-scope]").forEach((scope) => {
    const rows = all(scope, "[data-row]");
    const inputs = all(scope, "[data-filter]");
    const empty = by(scope, "[data-empty]");
    function update() {
      const keys = inputs.map((input) => [input.dataset.filter, clean(input.value)]);
      let count = 0;
      rows.forEach((row) => {
        row.hidden = !keys.every(([field, value]) => {
          if (!value) return true;
          if (field === "text") {
            const haystack = clean(row.dataset.keywords);
            return value.split(" ").every((word) => haystack.includes(word));
          }
          return clean(row.dataset[field]).split(" ").includes(value);
        });
        if (!row.hidden) count++;
      });
      if (empty) empty.hidden = count > 0;
      all(scope, "[data-document-group]").forEach((group) => {
        group.hidden = !all(group, "[data-row]").some((row) => !row.hidden);
      });
    }
    inputs.forEach((input) => {
      input.addEventListener("input", update);
      input.addEventListener("change", update);
    });
    update();
  });
}

function activateViews() {
  const bar = by(document, "[data-views]");
  if (!bar) return;
  const buttons = all(bar, "[data-view-button]");
  function select(mode) {
    all(document, "[data-view]").forEach((panel) => { panel.hidden = panel.dataset.view !== mode; });
    buttons.forEach((button) => { button.setAttribute("aria-pressed", String(button.dataset.viewButton === mode)); });
  }
  bar.hidden = false;
  buttons.forEach((button) => button.addEventListener("click", () => select(button.dataset.viewButton)));
  select("table");
}

async function activateElectives(scope) {
  const [choices, core, t] = await Promise.all([readJSON(paths.data + "electives.json"), baseline(), labels()]);
  const inputs = all(scope, "[data-elective]");
  const output = by(scope, "[data-elective-credits]");
  const results = by(scope, "[data-elective-results]");
  const known = new Map(choices.map((course) => [course.id, course]));
  const byId = new Map(core.courses.map((course) => [course.id, course]));
  let previously = {};
  try { previously = JSON.parse(safeStorage.get("electives") || "{}"); } catch { /* Invalid local file. */ }
  for (const input of inputs) {
    const prior = previously[input.dataset.elective];
    if (known.has(prior)) input.value = prior;
  }
  function update() {
    let total = 0;
    const used = new Set();
    const listing = element("ul");
    const selections = {};
    for (const input of inputs) {
      const semester = Number(input.dataset.elective);
      const item = known.get(input.value);
      selections[semester] = input.value;
      if (!item) continue;
      const li = element("li");
      const link = element("a", item.title[lang], { href: new URL("courses/" + item.id.toLowerCase() + "/index.html", new URL(paths.path, location.href)).href });
      const group = t[item.group === "analytics" ? "analyticsTrack" : item.group];
      li.append(link, " · " + group + " · ");
      const careers = element("a", t.careers, { href: new URL("careers/index.html", new URL(paths.path, location.href)).href });
      li.append(careers);
      if (used.has(item.id)) li.append(" · " + t.duplicate);
      else if (item.prerequisites.some((id) => byId.get(id)?.semester >= semester)) li.append(" · " + t.tooEarly);
      else total += item.credits;
      used.add(item.id);
      listing.append(li);
    }
    output.value = total;
    results.replaceChildren(listing);
    safeStorage.set("electives", JSON.stringify(selections));
  }
  inputs.forEach((input) => input.addEventListener("change", update));
  update();
}

function addScript(src) {
  return new Promise((resolve, reject) => {
    const tag = element("script", null, { src, async: "" });
    tag.addEventListener("load", resolve, { once: true });
    tag.addEventListener("error", reject, { once: true });
    document.head.append(tag);
  });
}

async function activateCharts(canvases) {
  const [core, t] = await Promise.all([baseline(), labels(), addScript(paths.chartjs)]);
  const colors = ["#3155c6", "#51668a", "#b55d1a", "#24677f", "#a83d61"];
  const semesterNumbers = core.semesters.map((_, i) => i + 1);
  const semesterLabels = semesterNumbers.map((n) => t.semester + " " + String(n).padStart(2, "0"));
  const records = semesterNumbers.map((n) => core.courses.filter((item) => item.semester === n));
  const sum = (items, key) => items.reduce((value, item) => value + item[key], 0);
  const totals = records.map((items) => sum(items, "credits"));
  const categories = JSON.parse(canvases[0].dataset.categoryLabels);
  const groups = Object.keys(categories);
  const band = (label, values, color = colors[0]) => ({ label, data: values, backgroundColor: color, borderRadius: 3 });
  const configurations = {
    semester: [semesterLabels, [band(t.credits, totals)]],
    "credit-groups": [Object.values(categories), [band(t.credits, groups.map((key) => sum(core.courses.filter((c) => c.ministryCategory === key), "credits")), colors)]],
    year: [[1, 2, 3, 4].map((n) => t.year + " " + n), [band(t.credits, totals.filter((_, i) => i % 2 === 0).map((value, i) => value + totals[i * 2 + 1]), colors[1])]],
    workload: [semesterLabels, [band(t.courseCount, records.map((group) => group.length), colors[1])]],
    theory: [semesterLabels, [
      band(t.theory, records.map((group) => sum(group, "theory")), colors[1]),
      band(t.practical, records.map((group) => sum(group, "practical")), colors[2]),
    ]],
    status: [[t.required, t.elective], [band(t.credits,
      ["required", "slot"].map((kind) => sum(core.courses.filter((item) => item.kind === kind), "credits")), colors)]],
    foundations: [["MATH", "STAT"], [band(t.credits,
      ["MATH", "STAT"].map((code) => sum(core.courses.filter((item) => item.id.startsWith(code)), "credits")), colors)]],
    "research-practice": [[t.research, t.practical], [band(t.credits,
      [sum(core.courses.filter((item) => item.group === "research"), "credits"), sum(core.courses, "practical")], colors)]],
  };
  const rtl = document.documentElement.dir === "rtl";
  canvases.forEach((canvas) => {
    const key = canvas.dataset.chart;
    const [names, datasets] = configurations[key];
    const doughnut = key === "credit-groups";
    const stacked = key === "theory";
    const font = rtl ? "Noto Arabic" : "Inter";
    new window.Chart(canvas, {
      type: doughnut ? "doughnut" : "bar",
      data: { labels: names, datasets },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        animation: matchMedia("(prefers-reduced-motion: reduce)").matches ? false : { duration: 460 },
        plugins: {
          legend: { display: doughnut || stacked, rtl, position: "bottom", labels: { font: { family: font } } },
          tooltip: { rtl, bodyFont: { family: font }, titleFont: { family: font } },
        },
        scales: doughnut ? {} : {
          x: { stacked, ticks: { maxRotation: 0, font: { family: font } }, reverse: rtl },
          y: { stacked, beginAtZero: true, ticks: { precision: 0 }, position: rtl ? "right" : "left" },
        },
      },
    });
  });
}

// Pure conservative scenario arithmetic. Missing active values remain null.
function calculateBudget(rows, scenario, exchange, contingency) {
  const levels = {essential: 0, optional: 1, future: 2};
  const limit = {A: 0, B: 1, C: 2}[scenario];
  if (limit === undefined) throw new Error("Unknown scenario");
  const valid = n => typeof n === "number" && Number.isFinite(n) && n >= 0;
  const count = n => valid(n) && Number.isSafeInteger(n);
  const factor = valid(contingency) && contingency <= 100 ? 1 + contingency / 100 : null;
  const round = n => Math.round((n + Number.EPSILON) * 100) / 100;
  const lines = rows.map(row => {
    const active = Object.hasOwn(levels, row.priority) && levels[row.priority] <= limit;
    if (!active) return {...row, active, shortage: null, cost: null};
    const shortage = count(row.required) && row.required === 0 ? 0 : count(row.required) && count(row.existing) ? Math.max(0,row.required-row.existing) : null;
    const unit = valid(row.price) && row.currency === "AFN" ? row.price : valid(row.price) && row.currency === "USD" && valid(exchange) && exchange > 0 ? row.price * exchange : null;
    const cost = shortage === 0 ? 0 : shortage !== null && unit !== null && Number.isFinite(shortage * unit) ? round(shortage * unit) : null;
    return {...row,active,shortage,cost};
  });
  const aggregate = list => ({priced: round(list.reduce((n,row) => n + (row.cost ?? 0),0)),unknown:list.filter(row => row.cost === null).length});
  const oneTime=aggregate(lines.filter(row=>row.active&&row.kind==="oneTime"));
  const recurring=aggregate(lines.filter(row=>row.active&&row.kind==="recurring"));
  const annual=Array.from({length:4},(_,i)=>{
    const selected=lines.filter(row=>row.active&&(row.kind==="recurring"||i===0&&row.kind==="oneTime"));
    const {priced:base,unknown}=aggregate(selected);
    const priced=factor===null?null:round(base*factor);
    return {year:i+1,base,priced,unknown,complete:unknown===0&&priced!==null?priced:null};
  });
  const unknown=annual.reduce((n,row)=>n+row.unknown,0);
  const priced=factor===null?null:round(annual.reduce((n,row)=>n+row.priced,0));
  return {lines,oneTime,recurring,annual,total:{priced,unknown,complete:unknown===0&&priced!==null?priced:null}};
}

function activateBudget(form) {
  const items=all(form,"[data-item]");
  const val=name=>{const field=form.elements.namedItem(name);if(!field||field.value===""||!field.validity.valid)return null;const n=Number(field.value);return Number.isFinite(n)?n:null;};
  const field=name=>form.elements.namedItem(name);
  const unknown=form.dataset.unknownLabel;
  const format=value=>value===null?unknown:money.format(value);
  const out=(key,value)=>{by(form,`[data-budget-result="${key}"]`).value=value;};
  const computer=field("qty-computer");let manual=computer.value!=="";
  function update(){
    const students=val("students"),sections=val("sections"),labs=val("laboratories"),ratio=val("ratio");
    const required=students!==null&&sections>0&&labs>0&&ratio>0?Math.ceil(Math.ceil(students/sections)/ratio)*Math.min(sections,labs):null;
    if(!manual)computer.value=required??"";
    const rows=items.map(item=>({id:item.dataset.item,kind:item.dataset.kind,priority:item.dataset.priority,required:val("qty-"+item.dataset.item),existing:val("existing-"+item.dataset.item),price:val("price-"+item.dataset.item),currency:field("currency-"+item.dataset.item).value}));
    const result=calculateBudget(rows,field("scenario").value,val("exchange"),val("contingency"));
    for(const row of result.lines){
      const element=by(form,`[data-budget-row="${row.id}"]`);element.hidden=!row.active;
      by(form,`[data-shortage="${row.id}"]`).value=row.active?format(row.shortage):form.dataset.excludedLabel;
      by(form,`[data-cost="${row.id}"]`).value=row.active?format(row.cost):form.dataset.excludedLabel;
    }
    const computers=result.lines.find(row=>row.id==="computer");out("requiredComputers",format(computers?.required??null));out("shortage",format(computers?.shortage??null));
    for(const key of ["oneTime","recurring"]){const value=result[key];out(key,format(value.priced)+" AFN"+(value.unknown?" + "+unknown:""));}
    for(const [id,row] of [...result.annual.map(row=>[row.year,row]),["total",result.total]]){
      by(form,`[data-budget-priced="${id}"]`).value=format(row.priced);
      by(form,`[data-budget-complete="${id}"]`).value=format(row.complete);
      by(form,`[data-budget-unknown="${id}"]`).value=money.format(row.unknown);
    }
    by(form,"[data-budget-feedback]").textContent=result.total.complete===null?unknown:"";
  }
  form.addEventListener("submit",event=>event.preventDefault());
  form.addEventListener("input",event=>{if(event.target===computer)manual=computer.value!=="";update();});
  form.addEventListener("change",update);
  form.addEventListener("reset",()=>{manual=false;setTimeout(update,0);});update();
}

const supported = ["add", "remove", "move", "change", "merge", "prerequisites", "weeks", "reason"];

function simulate(base, changes) {
  if (!Array.isArray(changes) || changes.length > 200) throw new Error("Invalid scenario");
  const courses = new Map(base.courses.map((c) => [c.id, { ...c, prerequisites: [...c.prerequisites] }]));
  for (const [index, change] of changes.entries()) {
    const { type, course, target, reason, title, credits, semester, outline } = change || {};
    if (!supported.includes(type) || typeof reason !== "string" || !reason.trim() || reason.length > 1800) throw new Error("Invalid operation");
    const current = courses.get(course);
    const other = courses.get(target);
    const validSemester = Number.isInteger(semester) && semester >= 1 && semester <= 8;
    const validCredits = Number.isInteger(credits) && credits >= 1 && credits <= 4;
    if (type === "add") {
      if (!validSemester || !validCredits || typeof title !== "string" || !title.trim() || title.length > 180) throw new Error("Invalid course");
      const id = "NEW-" + (index + 1);
      courses.set(id, { id, code: id, title: { [lang]: title }, semester, credits, kind: "required", prerequisites: [] });
    } else if (type === "reason") {
      continue;
    } else {
      if (!current) throw new Error("Unknown course");
      if (type === "remove") courses.delete(course);
      if (type === "move") {
        if (!validSemester) throw new Error("Invalid semester");
        current.semester = semester;
      }
      if (type === "change" || type === "merge") {
        if (!validCredits) throw new Error("Invalid credits");
        current.credits = credits;
      }
      if (type === "merge") {
        if (!other || course === target) throw new Error("Invalid merge");
        current.prerequisites = [...new Set([...current.prerequisites, ...other.prerequisites])].filter((key) => key !== target && key !== course);
        courses.delete(target);
        for (const item of courses.values()) {
          item.prerequisites = [...new Set(item.prerequisites.map((key) => key === target ? course : key))];
        }
      }
      if (type === "prerequisites") {
        if (!other || course === target) throw new Error("Invalid prerequisite");
        current.prerequisites = current.prerequisites.includes(target) ?
          current.prerequisites.filter((key) => key !== target) : [...current.prerequisites, target];
      }
      if (type === "weeks") {
        if (typeof outline !== "string" || !outline.trim() || outline.length > 3000) throw new Error("Invalid outline");
      }
    }
  }
  return [...courses.values()];
}

async function activateReview(scope) {
  const [core, t] = await Promise.all([baseline(), labels()]);
  const form = by(scope, "[data-review-form]");
  const byId = new Map(core.courses.map((course) => [course.id, course]));
  const log = by(scope, "[data-review-log]");
  const warnings = by(scope, "[data-review-warnings]");
  const status = by(scope, "[data-review-message]");
  let changes = [];
  try {
    const saved = JSON.parse(safeStorage.get("scenario") ?? '{"changes":[]}');
    simulate(core, saved.changes);
    changes = saved.changes;
  } catch { /* Invalid or obsolete local file. */ }
  const keyNames = (key) => byId.get(key)?.code ?? key ?? "";
  const showLine = (item) => [
    t[item.type], keyNames(item.course), keyNames(item.target), item.title, item.semester,
    item.credits, item.outline, item.reason,
  ].filter(Boolean).join(" · ");
  function update() {
    const draft = simulate(core, changes);
    const draftById = new Map(draft.map((c) => [c.id, c]));
    const credits = Array(8).fill(0);
    const messages = [];
    draft.forEach((course) => {
      credits[course.semester - 1] += course.credits;
      course.prerequisites.forEach((id) => {
        const prereq = draftById.get(id);
        if (!prereq || prereq.semester >= course.semester) messages.push(course.code + " / " + id + " · " + t.tooEarly);
      });
    });
    credits.forEach((value, i) => {
      by(scope, '[data-review-semester="' + (i + 1) + '"]').textContent = value;
      if (value > core.semesters[i]) messages.push(t.semester + " " + (i + 1) + " · " + t.workload);
    });
    by(scope, "[data-review-total]").textContent = credits.reduce((total, value) => total + value, 0);
    log.replaceChildren(...changes.map((change) => element("li", showLine(change))));
    warnings.replaceChildren(...messages.map((message) => element("li", message)));
    safeStorage.set("scenario", JSON.stringify({ version: core.version, changes }));
  }
  function controls() {
    all(form, "[data-op]").forEach((field) => {
      const active = field.dataset.op.split(" ").includes(form.elements.type.value);
      field.hidden = !active;
      field.querySelector("input, select, textarea").disabled = !active;
    });
  }
  form.elements.type.addEventListener("change", controls);
  form.addEventListener("submit", (event) => {
    event.preventDefault();
    const values = Object.fromEntries(new FormData(form));
    for (const key of ["semester", "credits"]) {
      if (key in values) values[key] = Number(values[key]);
    }
    try {
      simulate(core, [...changes, values]);
      changes.push(values);
      update();
      status.textContent = t.saved;
      form.reset();
      controls();
    } catch { status.textContent = t.invalid; }
  });
  by(scope, "[data-review-reset]").addEventListener("click", () => { changes = []; update(); status.textContent = t.saved; });
  by(scope, "[data-review-copy]").addEventListener("click", async () => {
    try {
      await navigator.clipboard.writeText(changes.map(showLine).join("\n"));
      status.textContent = t.copied;
    } catch { status.textContent = t.copyFailed; }
  });
  const importer = by(scope, "[data-review-import]");
  importer.addEventListener("change", async () => {
    try {
      const file = importer.files[0];
      if (!file || file.size > 1000000) throw new Error("Invalid import");
      const candidate = JSON.parse(await file.text());
      if (![core.version, "0.2"].includes(candidate.version)) throw new Error("Version mismatch");
      simulate(core, candidate.changes);
      changes = candidate.changes;
      update();
      status.textContent = t.saved;
    } catch { status.textContent = t.invalid; }
    importer.value = "";
  });
  controls();
  update();
}

function activatePresentation(scope) {
  const slides = all(scope, "[data-slide]");
  const next = by(scope, '[data-slide-move="1"]');
  const previous = by(scope, '[data-slide-move="-1"]');
  const progress = by(scope, "progress");
  const count = by(scope, "[data-slide-count]");
  const fullscreen = by(scope, "[data-fullscreen]");
  const section = by(scope,"[data-slide-select]");
  let current = 0;
  let touch;
  function show(index, focus = false) {
    current = Math.min(slides.length - 1, Math.max(0, index));
    slides.forEach((slide, number) => { slide.hidden = number !== current; });
    previous.disabled = current === 0;
    next.disabled = current === slides.length - 1;
    progress.value = current + 1;
    count.value = `${current + 1} / ${slides.length}`;
    if(section)section.value=String(current);
    all(scope,"[data-slide-number]").forEach((button,i)=>button.setAttribute("aria-pressed",String(i===current)));
    all(document, "[data-language]").forEach((link) => { link.hash = slides[current].id; });
    if (focus) {
      history.replaceState(null, "", "#" + slides[current].id);
      by(slides[current], "[tabindex]").focus({ preventScroll: true });
      scope.scrollIntoView({ block: "start", behavior: "instant" });
    }
  }
  const fromHash = () => { const index = slides.findIndex(slide => "#" + slide.id === location.hash); if (index >= 0) show(index); };
  show(Math.max(0, slides.findIndex((slide) => "#" + slide.id === location.hash)));
  window.addEventListener("hashchange", fromHash);
  if(section)section.addEventListener("change",()=>show(Number(section.value),true));
  all(scope,"[data-slide-number]").forEach((button,i)=>button.addEventListener("click",()=>show(i,true)));
  previous.addEventListener("click", () => show(current - 1, true));
  next.addEventListener("click", () => show(current + 1, true));
  if (document.fullscreenEnabled && scope.requestFullscreen) {
    fullscreen.hidden = false;
    fullscreen.addEventListener("click", () => {
      const change = document.fullscreenElement ? document.exitFullscreen() : scope.requestFullscreen();
      change.catch(() => { fullscreen.hidden = true; });
    });
  }
  const rtl = document.documentElement.dir === "rtl";
  document.addEventListener("keydown", (event) => {
    if (event.altKey || event.ctrlKey || event.metaKey || event.target?.matches?.("input, select, textarea, a, button, summary, [contenteditable=true]")) return;
    const offsets = { ArrowLeft: rtl ? 1 : -1, ArrowRight: rtl ? -1 : 1, PageUp: -1, PageDown: 1, " ": 1 };
    if (event.key === "Home" || event.key === "End" || event.key in offsets) {
      event.preventDefault();
      show(event.key === "Home" ? 0 : event.key === "End" ? slides.length - 1 : current + offsets[event.key], true);
    }
  });
  scope.addEventListener("touchstart", (event) => {
    touch = event.touches.length === 1 ? event.touches[0] : null;
  }, { passive: true });
  scope.addEventListener("touchend", (event) => {
    if (!touch || !event.changedTouches.length) return;
    const last = event.changedTouches[0];
    const dx = last.clientX - touch.clientX;
    const dy = last.clientY - touch.clientY;
    if (Math.abs(dx) > 60 && Math.abs(dx) > 1.5 * Math.abs(dy)) show(current + (rtl ? Math.sign(dx) : -Math.sign(dx)), true);
    touch = null;
  }, { passive: true });
}

function activateTermExplorer(scope) {
  const terms = all(scope, ".term");
  const panels = all(scope, ".term-panel");
  const tabs = all(scope, "[data-term]");
  const earlier = by(scope, '[data-term-move="-1"]');
  const later = by(scope, '[data-term-move="1"]');
  const query = by(scope, "[data-term-filter]");
  const category = by(scope,"[data-term-category-filter]");
  const kind = by(scope,"[data-term-kind-filter]");
  const empty = by(scope,"[data-term-empty]");
  const rtl = document.documentElement.dir === "rtl";
  let current = 0;
  function filter() {
    const words = clean(query.value).split(" ").filter(Boolean);
    let shown=0;
    all(terms[current], "tbody tr").forEach((row) => {
      row.hidden = !words.every(word=>clean((row.dataset.keywords||"")+" "+row.textContent).includes(word)) || !!category.value&&row.dataset.termCategory!==category.value || !!kind.value&&row.dataset.termKind!==kind.value;
      if(!row.hidden)shown++;
    });
    const choices=by(terms[current],".elective-choices");
    if(choices){const showChoices=(!kind.value||kind.value==="slot")&&(!category.value||category.value==="elective");choices.hidden=!showChoices;
      all(choices,".elective-option").forEach(card=>{card.hidden=!words.every(word=>clean(card.textContent).includes(word));if(showChoices&&!card.hidden)shown++;});}
    empty.hidden=shown>0;
  }
  function select(index, { focus = false, updateHash = false } = {}) {
    const previousIndex=current;
    current = Math.max(0, Math.min(terms.length - 1, index));
    if(previousIndex!==current){query.value="";category.value="";kind.value="";}
    terms.forEach((term, number) => { term.open = number === current; });
    panels.forEach((panel, number) => { panel.hidden = number !== current; });
    tabs.forEach((tab, number) => {
      tab.setAttribute("aria-selected", String(number === current));
      tab.tabIndex = number === current ? 0 : -1;
    });
    earlier.disabled = current === 0;
    later.disabled = current === terms.length - 1;
    filter();
    if (updateHash) history.replaceState(null, "", "#" + terms[current].id);
    all(document, "[data-language]").forEach((link) => { link.hash = terms[current].id; });
    if (focus) tabs[current].focus();
  }
  const fromHash = () => {
    const number = terms.findIndex((term) => "#" + term.id === location.hash);
    if (number >= 0) select(number);
  };
  scope.dataset.enhanced = "true";
  panels.forEach(panel => { panel.setAttribute("role", "tabpanel"); panel.tabIndex = 0; });
  by(scope, "[data-term-controls]").hidden = false;
  select(0);
  fromHash();
  window.addEventListener("hashchange", fromHash);
  tabs.forEach((tab, i) => {
    tab.addEventListener("click", () => select(i, { updateHash: true }));
    tab.addEventListener("keydown", (event) => {
      const shifts = { ArrowRight: rtl ? -1 : 1, ArrowLeft: rtl ? 1 : -1, ArrowDown: 1, ArrowUp: -1 };
      if (!(event.key in shifts) && event.key !== "Home" && event.key !== "End") return;
      event.preventDefault();
      const position = event.key === "Home" ? 0 : event.key === "End" ? terms.length - 1 : (i + shifts[event.key] + terms.length) % terms.length;
      select(position, { focus: true, updateHash: true });
    });
  });
  earlier.addEventListener("click", () => select(current - 1, { updateHash: true }));
  later.addEventListener("click", () => select(current + 1, { updateHash: true }));
  query.addEventListener("input", filter);
  category.addEventListener("change",filter);kind.addEventListener("change",filter);
  terms.forEach((term, number) => {
    term.addEventListener("toggle", () => {
      if (term.open && number !== current) select(number, { updateHash: true });
    });
  });
}

function activateCreditVisual(scope) {
  const switcher = by(scope, "[data-credit-switch]");
  const status = by(scope, "[data-credit-tooltip]");
  const points = all(scope, "[data-credit-point]");
  switcher.hidden = false;
  function show(point, active) {
    if (!point) return;
    status.textContent = point.dataset.creditPoint;
    if (active) all(point.parentElement, "[data-credit-point]").forEach((peer) => {
      peer.setAttribute("aria-pressed", String(peer === point));
    });
  }
  for (const point of points) {
    point.addEventListener("pointerenter", () => show(point, false));
    point.addEventListener("focus", () => show(point, false));
    point.addEventListener("click", () => show(point, true));
  }
  scope.addEventListener("pointerleave", () => show(by(scope, '[data-credit-mode]:not([hidden]) [aria-pressed="true"]'), false));
  for (const toggle of all(switcher, "[data-credit-view]")) {
    toggle.addEventListener("click", () => {
      all(switcher, "button").forEach((button) => button.setAttribute("aria-pressed", String(button === toggle)));
      all(scope, "[data-credit-mode]").forEach((mode) => {
        mode.hidden = mode.dataset.creditMode !== toggle.dataset.creditView;
        if (!mode.hidden) show(by(mode, '[aria-pressed="true"]'), false);
      });
    });
  }
  if (points.length) show(points[0], false);
  if (!window.IntersectionObserver) return;
  const observer = new IntersectionObserver((entries) => {
    if (entries.some((entry) => entry.isIntersecting)) {
      scope.classList.add("is-visible");
      observer.disconnect();
    }
  }, { threshold: .25 });
  observer.observe(scope);
}

function activateSiteChrome() {
  const search = by(document, "#quick-search");
  const trigger = by(document, "[data-open-search]");
  if (search?.showModal && trigger) {
    trigger.addEventListener("click", (event) => {
      if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
      event.preventDefault();
      search.showModal();
    });
    search.addEventListener("click", (event) => {
      if (event.target !== search) return;
      const bounds = search.getBoundingClientRect();
      if (event.clientX < bounds.left || event.clientX > bounds.right || event.clientY < bounds.top || event.clientY > bounds.bottom) search.close();
    });
  }
  const masthead = by(document, ".masthead");
  if (masthead) {
    const update = () => masthead.classList.toggle("is-scrolled", scrollY > 82);
    masthead.classList.add("is-sticky");
    update();
    window.addEventListener("scroll", update, { passive: true });
  }
  const metrics = by(document, "[data-academic-metrics]");
  if (window.IntersectionObserver) {
    const sectionObserver = new IntersectionObserver((entries) => {
      entries.filter((entry) => entry.isIntersecting).forEach(({ target }) => {
        target.classList.add("has-entered");
        sectionObserver.unobserve(target);
      });
    }, { threshold: .14 });
    all(document, "main > .section").forEach((section) => sectionObserver.observe(section));
  }
  if (metrics && window.IntersectionObserver && !matchMedia("(prefers-reduced-motion: reduce)").matches) {
    const observer = new IntersectionObserver((entries) => {
      if (!entries.some((entry) => entry.isIntersecting)) return;
      observer.disconnect();
      const values = all(metrics, "[data-stat]");
      const start = performance.now();
      function count(now) {
        const fraction = Math.min((now - start) / 530, 1);
        values.forEach((item) => { item.textContent = Math.round(Number(item.dataset.stat) * (.82 + .18 * fraction)); });
        if (fraction < 1) requestAnimationFrame(count);
      }
      requestAnimationFrame(count);
    }, { threshold: .42 });
    observer.observe(metrics);
  }
}

function activateWeeklyOutlines(scope){
  const items=all(scope,"[data-week-item]");const input=by(scope,"[data-week-search]");const empty=by(scope,"[data-week-empty]");
  by(scope,"[data-week-controls]").hidden=false;
  let saved=new Map();
  function filter(){const words=clean(input.value).split(" ").filter(Boolean);let visible=0;
    if(words.length&&!saved.size)items.forEach(item=>saved.set(item,item.open));
    items.forEach(item=>{item.hidden=!words.every(word=>clean(item.textContent).includes(word));if(!item.hidden){visible++;if(words.length)item.open=true;else if(saved.has(item))item.open=saved.get(item);}});
    if(!words.length)saved.clear();empty.hidden=visible>0;
  }
  input.addEventListener("input",filter);
  by(scope,"[data-week-expand]").addEventListener("click",()=>items.filter(item=>!item.hidden).forEach(item=>item.open=true));
  by(scope,"[data-week-collapse]").addEventListener("click",()=>items.filter(item=>!item.hidden).forEach(item=>item.open=false));
  function openHash(){const target=items.find(item=>"#"+item.id===location.hash);if(target){if(input.value){input.value="";filter();}target.open=true;}}
  openHash();window.addEventListener("hashchange",openHash);
  // Only an explicit summary activation selects a shareable week. Bulk expansion and search must not rewrite the selected URL.
  items.forEach(item=>by(item,":scope > summary").addEventListener("click",()=>{
    if(!item.open&&!input.value)history.replaceState(null,"","#"+item.id);
  }));
}

function boot() {
  if (paths.publicDefault === "true") {
    const chosen = safeStorage.get("language");
    const remembered = all(document, "[data-language]").find((link) => link.dataset.language === chosen);
    if (remembered && chosen !== lang) {
      location.replace(remembered.href);
      return;
    }
  }
  all(document, "[data-language]").forEach(link => link.addEventListener("click", () => {
    safeStorage.set("language",link.dataset.language);
    if(!by(document,"[data-term-explorer]")&&!by(document,"[data-presentation]"))link.hash=location.hash;
    if(location.search)link.search=location.search;
  }));
  all(document, "[data-print]").forEach((button) => button.addEventListener("click", () => window.print()));
  all(document, "[data-check]").forEach((box) => {
    const key = "check:" + box.dataset.check;
    box.checked = safeStorage.get(key) === "true";
    box.addEventListener("change", () => safeStorage.set(key, String(box.checked)));
  });
  activateMenus();
  activateFilters();
  activateViews();
  all(document,"[data-week-outline]").filter(scope=>!by(scope,"[data-week-picker]")).forEach(activateWeeklyOutlines);
  activateSiteChrome();
  anySearchFromUrl();
  const presentation = by(document, "[data-presentation]");
  if (presentation) activatePresentation(presentation);
  all(document, "[data-documents-panel]").forEach((panel) => {
    const selector = by(panel, "[data-document-language]");
    selector.addEventListener("change", () => all(panel, "[data-edition]").forEach((item) => {
      item.hidden = item.dataset.edition !== selector.value;
    }));
  });
  const terms = by(document, "[data-term-explorer]");
  if (terms) activateTermExplorer(terms);
  const creditVisual = by(document, "[data-credit-visual]");
  if (creditVisual) activateCreditVisual(creditVisual);
  const staffing = by(document, "[data-staff-plan]");
  if (staffing) {
    const input = (name) => Number(by(staffing, '[name="' + name + '"]').value);
    staffing.addEventListener("input", () => {
      const hours = input("hours");
      const load = input("load");
      const sections = input("sections");
      by(staffing, "[data-staff-result]").value = hours > 0 && load > 0 && sections > 0 ?
        money.format(Math.ceil(hours * sections / load)) : "—";
    });
  }
  const optional = [
    ["[data-elective-tool]", activateElectives], ["[data-budget]", activateBudget], ["[data-review]", activateReview],
  ];
  for (const [selector, feature] of optional) {
    const scope = by(document, selector);
    if (scope) Promise.resolve().then(() => feature(scope)).catch(() => scope.setAttribute("data-unavailable", "true"));
  }
  const charts = all(document, "[data-chart]");
  if (charts.length) activateCharts(charts).catch(() => charts.forEach((item) => { item.hidden = true; }));
}

function anySearchFromUrl() {
  const search = by(document, "[data-filter=text]");
  const query = new URL(location.href).searchParams.get("q");
  if (search && query) {
    search.value = query.slice(0, 180);
    search.dispatchEvent(new Event("input", { bubbles: true }));
  }
}
boot();

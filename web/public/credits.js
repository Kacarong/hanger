// 학점 (계획): 채워야 하는 학점(교양·주전공·자선등)과 앞으로 들을 학기별 과목을 적으면, 학기마다 채우는 학점과
// 그 뒤 남는 학점을 바로 계산한다. 남은 것보다 많이 들은 교양·전공 학점은 자선등(자유선택)으로 넘어간다.
// 고치는 대로 계획 전체를 저장한다(PUT /api/credit-plan).
export const KINDS = ["전필", "전선", "필교", "균교", "자선"];
export const AREA_OF = { 전필: "전공", 전선: "전공", 필교: "교양", 균교: "교양", 자선: "자선" };
const AREAS = ["교양", "전공", "자선"];
const AREA_NAME = { 교양: "교양", 전공: "주전공", 자선: "자선등" };
const SAVE_DELAY = 500; // 입력이 멈추고 이만큼(ms) 뒤에 저장

const num = (n) => String(Math.round(n * 10) / 10);
const sum = (o) => AREAS.reduce((a, k) => a + o[k], 0);

// 학기마다: before(이 학기 전 남은 학점), taken(이수 구분별로 들은 학점), counted(채운 학점), left(이 학기 뒤 남은 학점),
// over(다 채우고도 넘친 학점), total(이 학기 학점), design(설계 학점).
export function tally(plan) {
  let left = { ...plan.need };
  return plan.semesters.map((s) => {
    const before = left;
    const taken = { 교양: 0, 전공: 0, 자선: 0 };
    for (const c of s.courses) taken[AREA_OF[c.kind]] += c.credits;
    const counted = { 교양: Math.min(taken.교양, before.교양), 전공: Math.min(taken.전공, before.전공) };
    const free = taken.자선 + (taken.교양 - counted.교양) + (taken.전공 - counted.전공);
    counted.자선 = Math.min(free, before.자선);
    left = { 교양: before.교양 - counted.교양, 전공: before.전공 - counted.전공, 자선: before.자선 - counted.자선 };
    return { before, taken, counted, left, over: free - counted.자선, total: sum(taken), design: s.courses.filter((c) => c.design).reduce((a, c) => a + c.credits, 0) };
  });
}

// "3학년 1학기" 다음은 "3학년 2학기", 그다음은 "4학년 1학기".
export function nextName(name) {
  const m = /^(\d+)학년 ([12])학기$/.exec(name ?? "");
  if (!m) return name === undefined ? "1학년 1학기" : "";
  return m[2] === "1" ? `${m[1]}학년 2학기` : `${Number(m[1]) + 1}학년 1학기`;
}

export function mount(root, { icon, call, el, showError }) {
  let plan = null;
  let timer = null;
  let saving = Promise.resolve();
  let edits = 0; // 고친 횟수: 읽는 동안 고쳤으면 늦게 온 계획으로 덮지 않는다
  let sending = 0; // 서버로 가는 중인 저장 수
  let refresh = []; // 숫자만 다시 쓰는 함수들(입력 중인 칸은 그대로 둔다)

  const state = el("span", { className: "muted cr-state" });
  const needBox = el("div", { className: "cr-need" });
  const stats = el("div", { className: "stats" });
  const list = el("div", { className: "cr-list" });
  root.replaceChildren(needBox, stats, list);

  const put = () => (sending++, call("/api/credit-plan", { method: "PUT", body: plan }).finally(() => sending--));
  function save() {
    edits++;
    clearTimeout(timer);
    state.textContent = "저장 중…";
    timer = setTimeout(() => {
      timer = null;
      saving = saving.then(put).then(
        () => (state.textContent = timer ? "저장 중…" : "저장됨"),
        (e) => ((state.textContent = "저장 못 함"), showError(e)),
      );
    }, SAVE_DELAY);
  }
  // 저장 전에 페이지를 닫으면 바로 보낸다.
  addEventListener("pagehide", () => {
    if (!timer) return;
    clearTimeout(timer);
    timer = null;
    fetch("/api/credit-plan", { method: "PUT", keepalive: true, headers: { "Content-Type": "application/json" }, body: JSON.stringify(plan) });
  });
  // 숫자·글자 칸: 고치면 저장하고 계산만 다시. 구분·설계·추가·삭제처럼 모양이 바뀌면 다 다시 그린다.
  const edited = () => (recalc(), save());
  const changed = () => (render(), save());

  // 아직 서버에 안 간 고침이 있거나 읽는 동안 고쳤으면, 화면의 계획이 더 새것이라 그대로 둔다.
  async function load() {
    if (timer || sending) return;
    const seen = edits;
    const got = await call("/api/credit-plan");
    if (seen !== edits || timer || sending) return;
    plan = got;
    render();
  }

  const areaLine = (o, label) =>
    el("span", { className: "cr-areas" }, label ? el("span", { className: "muted", textContent: label }) : null, ...AREAS.map((a) => el("span", {}, `${AREA_NAME[a]} `, el("b", { textContent: num(o[a]) }))), el("span", { className: "cr-total" }, "총 ", el("b", { textContent: num(sum(o)) })));
  const numInput = (value, max, onvalue, label) =>
    el("input", {
      className: "input credits",
      type: "number",
      min: 0,
      max,
      step: 0.5,
      value,
      ariaLabel: label,
      oninput() {
        const n = Number(this.value);
        if (this.value === "" || !(n >= 0 && n <= max) || !Number.isInteger(n * 2)) return;
        onvalue(n);
        edited();
      },
    });

  function render() {
    refresh = [];
    const needTotal = el("b");
    needBox.replaceChildren(
      el("strong", { textContent: "채워야 하는 학점" }),
      ...AREAS.map((a) => el("label", {}, AREA_NAME[a], numInput(plan.need[a], 300, (n) => (plan.need[a] = n), `채워야 하는 ${AREA_NAME[a]} 학점`))),
      el("span", { className: "cr-total" }, "총 ", needTotal),
      el("span", { className: "grow" }),
      state,
    );
    refresh.push(() => (needTotal.textContent = num(sum(plan.need))));
    list.replaceChildren(...plan.semesters.map(semCard), el("button", { className: "btn cr-add-sem", type: "button", onclick: addSemester }, icon("plus"), "학기 추가"));
    recalc();
  }

  function recalc() {
    const t = tally(plan);
    const left = t.at(-1)?.left ?? plan.need;
    const stat = (label, value, sub, warn) => el("div", { className: "stat" }, el("div", { className: "label", textContent: label }), el("div", { className: "value" + (warn ? " warn" : ""), textContent: value }), el("div", { className: "sub", textContent: sub }));
    const over = t.reduce((a, x) => a + x.over, 0);
    stats.replaceChildren(
      stat("계획한 학점", num(t.reduce((a, x) => a + x.total, 0)), `${plan.semesters.length}학기`),
      stat("다 듣고 남는 학점", num(sum(left)), AREAS.map((a) => `${AREA_NAME[a]} ${num(left[a])}`).join(" · "), sum(left) > 0),
      stat("넘치는 학점", num(over), "채워야 하는 것보다 더 듣는 학점"),
      stat("설계 학점", num(t.reduce((a, x) => a + x.design, 0)), "설계로 표시한 과목"),
    );
    for (const f of refresh) f(t);
  }

  function semCard(s, i) {
    const before = el("div", { className: "cr-before" });
    const foot = el("div", { className: "cr-foot" });
    refresh.push((t) => {
      const x = t[i];
      before.replaceChildren(areaLine(x.before, "시작"));
      const got = AREAS.filter((a) => x.counted[a]).map((a) => `${AREA_NAME[a]} ${num(x.counted[a])}`);
      foot.replaceChildren(
        el("span", { className: "cr-got" }, el("b", { textContent: `${num(x.total)}학점` }), got.length ? ` — 채우는 것: ${got.join(", ")}` : "", x.design ? ` · 설계 ${num(x.design)}` : "", x.over ? el("span", { className: "cr-over", textContent: ` · 넘침 ${num(x.over)}` }) : null),
        areaLine(x.left, "남는 학점"),
      );
    });
    const row = (c) =>
      el(
        "tr",
        {},
        el("td", {}, el("input", { className: "input", value: c.name, maxLength: 100, placeholder: "과목명", ariaLabel: "과목명", oninput() { c.name = this.value; save(); } })),
        el("td", { className: "num" }, numInput(c.credits, 30, (n) => (c.credits = n), "학점")),
        el("td", {}, el("select", { className: `input cr-kind k-${AREA_OF[c.kind]}`, ariaLabel: "이수 구분", onchange() { c.kind = this.value; changed(); } }, ...KINDS.map((k) => el("option", { value: k, textContent: k, selected: k === c.kind })))),
        el("td", {}, el("label", { className: "cr-design", title: "설계 과목" }, el("input", { type: "checkbox", checked: c.design, ariaLabel: "설계", onchange() { c.design = this.checked; changed(); } }))),
        el("td", { className: "hide-sm" }, el("input", { className: "input", value: c.note, maxLength: 200, placeholder: "메모", ariaLabel: "메모", oninput() { c.note = this.value; save(); } })),
        el("td", { className: "actions" }, el("button", { className: "btn ghost sm danger", type: "button", title: "과목 삭제", ariaLabel: "과목 삭제", onclick: () => (s.courses.splice(s.courses.indexOf(c), 1), changed()) }, icon("trash"))),
      );
    const addCourse = () => {
      s.courses.push({ name: "", credits: 3, kind: s.courses.at(-1)?.kind ?? "전선", design: false, note: "" });
      changed();
      list.children[i].querySelector("tbody tr:last-child input")?.focus();
    };
    return el(
      "section",
      { className: "cr-sem" },
      el(
        "div",
        { className: "cr-head" },
        el("input", { className: "input cr-name", value: s.name, maxLength: 40, placeholder: "학기 이름", ariaLabel: "학기 이름", oninput() { s.name = this.value; save(); } }),
        before,
        el("span", { className: "grow" }),
        el("button", { className: "btn ghost sm danger", type: "button", title: "학기 삭제", ariaLabel: "학기 삭제", onclick: () => removeSemester(s) }, icon("trash")),
      ),
      el(
        "table",
        { className: "table cr-table" },
        el("thead", {}, el("tr", {}, el("th", { textContent: "과목명" }), el("th", { className: "num", textContent: "학점" }), el("th", { textContent: "구분" }), el("th", { textContent: "설계" }), el("th", { className: "hide-sm", textContent: "메모" }), el("th"))),
        el("tbody", {}, ...s.courses.map(row)),
      ),
      el("div", { className: "cr-add" }, el("button", { className: "btn ghost sm", type: "button", onclick: addCourse }, icon("plus"), "과목 추가")),
      foot,
    );
  }

  async function addSemester() {
    if (!plan) await load(); // 처음 읽기 전에 누른 경우
    if (plan.semesters.length >= 20) return showError(new Error("학기는 20개까지 적을 수 있습니다"));
    plan.semesters.push({ name: nextName(plan.semesters.at(-1)?.name), courses: [] });
    changed();
    list.children[plan.semesters.length - 1].querySelector(".cr-name").focus();
  }

  function removeSemester(s) {
    if (s.courses.length && !confirm(`"${s.name || "이 학기"}" 와 과목 ${s.courses.length}개를 삭제할까요?`)) return;
    plan.semesters.splice(plan.semesters.indexOf(s), 1);
    changed();
  }

  return { load, addSemester };
}

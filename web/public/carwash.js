// 세차: 세차 순서(내부·외부)와 살 제품을 적는 표 세 개. 칸에 바로 적으면 표 전체를 저장한다(PUT /api/carwash).
const TABLES = [
  { key: "inside", head: ["단계", "작업", "제품/도구", "비고"] },
  { key: "outside", head: ["단계", "작업", "제품/도구", "비고"] },
  { key: "products", head: ["종류", "가격", "제품명", "비고", "필수 사야할 것"] },
];
const SAVE_DELAY = 500; // 입력이 멈추고 이만큼(ms) 뒤에 저장

export function mount(root, { icon, call, el, showError }) {
  let data = null;
  let timer = null;
  let saving = Promise.resolve();
  let edits = 0; // 고친 횟수: 읽는 동안 고쳤으면 늦게 온 표로 덮지 않는다
  let sending = 0;

  const state = el("span", { className: "muted cw-state" });
  const list = el("div", { className: "cw-list" });
  root.replaceChildren(el("div", { className: "cw-head" }, el("strong", { textContent: "세차 순서" }), el("span", { className: "grow" }), state), list);

  const put = () => (sending++, call("/api/carwash", { method: "PUT", body: data }).finally(() => sending--));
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
    fetch("/api/carwash", { method: "PUT", keepalive: true, headers: { "Content-Type": "application/json" }, body: JSON.stringify(data) });
  });

  async function load() {
    if (timer || sending) return;
    const seen = edits;
    const got = await call("/api/carwash");
    if (seen !== edits || timer || sending) return;
    data = got;
    render();
  }

  // 칸은 글이 길면 줄을 바꿔 아래로 늘어난다.
  const fit = (t) => {
    t.style.height = "auto";
    t.style.height = t.scrollHeight + "px";
  };

  addEventListener("resize", () => root.hidden || list.querySelectorAll("textarea").forEach(fit)); // 폭이 바뀌면 줄 수도 바뀐다

  function render() {
    list.replaceChildren(...TABLES.map(table));
    list.querySelectorAll("textarea").forEach(fit);
  }

  function table({ key, head }) {
    const rows = data[key];
    const tbody = el("tbody");
    const row = (r) =>
      el(
        "tr",
        {},
        ...r.map((v, j) => el("td", {}, el("textarea", { className: "cw-cell", rows: 1, value: v, maxLength: 500, ariaLabel: head[j], oninput() { r[j] = this.value; fit(this); save(); } }))),
        el("td", { className: "cw-del" }, el("button", { className: "btn ghost sm danger", type: "button", title: "줄 삭제", ariaLabel: "줄 삭제", onclick: () => removeRow(rows, r) }, icon("trash"))),
      );
    tbody.append(...rows.map(row));
    const addRow = () => {
      if (rows.length >= 100) return showError(new Error("표마다 100줄까지 적을 수 있습니다"));
      rows.push(Array(head.length).fill(""));
      render();
      save();
      list.children[TABLES.findIndex((t) => t.key === key)].querySelector("tbody tr:last-child textarea").focus();
    };
    return el(
      "section",
      { className: "cw-box" },
      el("div", { className: "cw-scroll" }, el("table", { className: `cw-table w${head.length}` }, el("thead", {}, el("tr", {}, ...head.map((h) => el("th", { textContent: h })), el("th"))), tbody)),
      el("button", { className: "btn ghost sm cw-add", type: "button", onclick: addRow }, icon("plus"), "줄 추가"),
    );
  }

  function removeRow(rows, r) {
    if (r.some((c) => c.trim()) && !confirm("적어 둔 내용이 있는 줄입니다. 삭제할까요?")) return;
    rows.splice(rows.indexOf(r), 1);
    render();
    save();
  }

  return { load };
}

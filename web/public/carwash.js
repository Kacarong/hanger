// 세차: 세차 순서(내부·외부)와 살 제품을 적는 표 세 개. 칸에 바로 적으면 표 전체를 저장한다(PUT /api/carwash).
// 줄은 왼쪽 손잡이를, 열은 제목 칸을 끌어서 순서를 바꾼다. data.cols[key][i] = i 번째 자리에 있는 열(head 의 번호).
const TABLES = [
  { key: "inside", head: ["단계", "작업", "제품/도구", "비고"], width: [110, 215, 155, 170] },
  { key: "outside", head: ["단계", "작업", "제품/도구", "비고"], width: [110, 215, 155, 170] },
  { key: "products", head: ["종류", "가격", "제품명", "비고", "필수 사야할 것"], width: [110, 105, 215, 110, 105] },
];
const SAVE_DELAY = 500; // 입력이 멈추고 이만큼(ms) 뒤에 저장

export function mount(root, { icon, call, el, showError }) {
  let data = null;
  let timer = null;
  let saving = Promise.resolve();
  let edits = 0; // 고친 횟수
  let saved = 0; // 서버가 받았다고 답한 고친 횟수. edits 와 다르면 아직 저장 안 된 고침이 있다(실패한 것도)
  let sending = 0;
  const client = Math.random().toString(36).slice(2); // 이 화면: 서버는 같은 화면의 더 오래된 저장(seq)이 늦게 와도 버린다
  let seq = 0;

  const state = el("span", { className: "muted cw-state" });
  const list = el("div", { className: "cw-list" });
  root.replaceChildren(el("div", { className: "cw-head" }, el("strong", { textContent: "세차 순서" }), el("span", { className: "grow" }), state), list);

  const payload = () => ({ ...data, client, seq: ++seq });
  function put() {
    const upto = edits;
    sending++;
    return call("/api/carwash", { method: "PUT", body: payload() })
      .then(() => (saved = Math.max(saved, upto)))
      .finally(() => sending--);
  }
  // 지금 표를 저장한다. 실패해도 고친 내용은 화면에 그대로 두고, 다음에 고치거나 탭을 다시 열 때 또 보낸다.
  function flush() {
    timer = null;
    saving = saving.then(put).then(
      () => (state.textContent = timer ? "저장 중…" : edits === saved ? "저장됨" : "저장 중…"),
      (e) => ((state.textContent = "저장 못 함"), showError(e)),
    );
  }
  function save() {
    edits++;
    clearTimeout(timer);
    state.textContent = "저장 중…";
    timer = setTimeout(flush, SAVE_DELAY);
  }
  // 저장 안 된 고침이 있는 채로 페이지를 닫으면(보내는 중이던 저장이 끊길 수도 있으니 그때도) 바로 보낸다.
  addEventListener("pagehide", () => {
    if (!data || edits === saved) return;
    clearTimeout(timer);
    timer = null;
    fetch("/api/carwash", { method: "PUT", keepalive: true, headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload()) });
  });

  // 저장 안 된 고침이 있으면 서버의 표로 덮지 않고 다시 보낸다.
  async function load() {
    if (timer || sending) return;
    if (data && edits !== saved) return flush();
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

  function table({ key, head, width }) {
    const rows = data[key];
    const cols = data.cols[key];
    const tbody = el("tbody");
    const row = (r) =>
      el(
        "tr",
        {},
        el("td", { className: "cw-grip" }, el("button", { className: "drag-handle", type: "button", title: "끌어서 줄 순서 바꾸기", ariaLabel: "끌어서 줄 옮기기", onpointerdown: (ev) => moveRow(ev, rows, r) }, icon("grip"))),
        ...r.map((v, j) => el("td", {}, el("textarea", { className: "cw-cell", rows: 1, spellcheck: false, value: v, maxLength: 500, ariaLabel: head[cols[j]], oninput() { r[j] = this.value; fit(this); save(); } }))),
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
      el("div", { className: "cw-scroll" }, el("table", { className: "cw-table" }, el("thead", {}, el("tr", {}, el("th"), ...cols.map((c, i) => el("th", { className: "cw-col", textContent: head[c], title: "끌어서 열 순서 바꾸기", style: `width: ${width[c]}px`, onpointerdown: (ev) => moveCol(ev, key, i) })), el("th"))), tbody)),
      el("button", { className: "btn ghost sm cw-add", type: "button", onclick: addRow }, icon("plus"), "줄 추가"),
    );
  }

  // 손잡이를 누른 채 5px 넘게 움직이면 끌기 시작한다. 놓을 자리 앞뒤에 파란 선을 긋고, 놓으면 move(from, to) 로 옮긴다.
  // items: 놓을 자리를 가늠할 칸(줄이면 tr, 열이면 th), cells(i): i 번째 줄·열의 칸들.
  function drag(ev, vertical, items, from, cells, move) {
    if (ev.button !== 0) return;
    ev.preventDefault();
    document.activeElement?.blur();
    const handle = ev.currentTarget;
    handle.setPointerCapture(ev.pointerId);
    const pos = (e) => (vertical ? e.clientY : e.clientX);
    const start = pos(ev);
    const mark = vertical ? ["cw-row-before", "cw-row-after"] : ["cw-col-before", "cw-col-after"];
    let dragging = false;
    let to = from;
    const clear = () => items.forEach((_, i) => cells(i).forEach((c) => c.classList.remove(...mark)));
    handle.onpointermove = (e) => {
      const p = pos(e);
      if (!dragging && Math.abs(p - start) < 5) return;
      if (!dragging) {
        dragging = true;
        cells(from).forEach((c) => c.classList.add("cw-dragging"));
      }
      // 놓을 자리(0..items.length): 포인터가 가운데보다 앞에 있는 첫 칸의 앞.
      to = items.findIndex((it) => {
        const r = it.getBoundingClientRect();
        return p < (vertical ? r.top + r.height / 2 : r.left + r.width / 2);
      });
      if (to < 0) to = items.length;
      clear();
      if (to === from || to === from + 1) return;
      if (to < items.length) cells(to).forEach((c) => c.classList.add(mark[0]));
      else cells(to - 1).forEach((c) => c.classList.add(mark[1]));
    };
    handle.onpointerup = handle.onpointercancel = (e) => {
      handle.onpointermove = handle.onpointerup = handle.onpointercancel = null;
      clear();
      cells(from).forEach((c) => c.classList.remove("cw-dragging"));
      if (e.type !== "pointerup" || !dragging || to === from || to === from + 1) return;
      move(from, to > from ? to - 1 : to);
      render();
      save();
    };
  }
  const shift = (a, from, to) => a.splice(to, 0, a.splice(from, 1)[0]);

  function moveRow(ev, rows, r) {
    const trs = [...ev.currentTarget.closest("tbody").children];
    drag(ev, true, trs, rows.indexOf(r), (i) => [...trs[i].children], (from, to) => shift(rows, from, to));
  }

  function moveCol(ev, key, i) {
    const t = ev.currentTarget.closest("table");
    const ths = [...t.querySelectorAll("th.cw-col")];
    drag(ev, false, ths, i, (j) => [...t.querySelectorAll(`tr > :nth-child(${j + 2})`)], (from, to) => {
      shift(data.cols[key], from, to);
      data[key].forEach((r) => shift(r, from, to));
    });
  }

  function removeRow(rows, r) {
    if (r.some((c) => c.trim()) && !confirm("적어 둔 내용이 있는 줄입니다. 삭제할까요?")) return;
    rows.splice(rows.indexOf(r), 1);
    render();
    save();
  }

  return { load };
}

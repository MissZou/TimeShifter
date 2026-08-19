const plansStatus = document.getElementById("plans-status");
const plansList = document.getElementById("plans-list");
const backHomeButton = document.getElementById("back-home");
const refreshPlansButton = document.getElementById("refresh-plans");

let supabaseClient = null;

bootstrapPlansPage();

function bootstrapPlansPage() {
  backHomeButton.addEventListener("click", () => {
    window.location.href = "index.html";
  });
  refreshPlansButton.addEventListener("click", loadPlans);

  try {
    supabaseClient = createSupabaseClient();
    loadPlans();
  } catch (error) {
    plansStatus.textContent = "云端连接失败：" + error.message;
    renderEmpty("连接失败", "无法连接到云端服务，请稍后重试。");
  }
}

async function loadPlans() {
  if (!supabaseClient) {
    plansStatus.textContent = "Supabase 未初始化。";
    return;
  }

  plansStatus.textContent = "正在加载计划列表...";
  plansList.replaceChildren();

  const { data, error } = await supabaseClient
    .from("plans")
    .select("id, created_at, title, content, meta")
    .order("created_at", { ascending: false });

  if (error) {
    plansStatus.textContent = `加载失败：${error.message}`;
    return;
  }

  if (!data || data.length === 0) {
    plansStatus.textContent = "";
    renderEmpty("暂无已保存计划", "生成并保存第一份计划后，它将出现在这里。");
    return;
  }

  plansStatus.replaceChildren(
    createElement("span", "plan-count-badge", `共 ${data.length} 份计划`)
  );

  const fragments = data.map((item, index) => createPlanCard(item, index));
  plansList.replaceChildren(...fragments);
}

function renderEmpty(title, description) {
  const box = createElement("div", "plans-empty");
  box.innerHTML = `
    <div class="plans-empty-icon">✈</div>
    <p class="plans-empty-text"><strong>${title}</strong><br>${description}</p>
  `;
  plansList.replaceChildren(box);
}

function createPlanCard(item, index) {
  const card = createElement("article", "plan-item");
  card.style.animationDelay = `${index * 60}ms`;

  const top = createElement("div", "plan-item-top");
  const header = createElement("div", "plan-item-header");
  header.append(
    createElement("h3", "plan-item-title", item.title || "未命名计划"),
    createElement("span", "plan-item-date", formatDate(item.created_at))
  );
  top.append(header);

  const meta = item.meta && typeof item.meta === "object" ? item.meta : {};

  if (meta.originTimezone || meta.destinationTimezone) {
    const route = createElement("div", "plan-item-route");
    const originCity = timezoneCityLabel(meta.originTimezone, "未知");
    const destCity = timezoneCityLabel(meta.destinationTimezone, "未知");
    route.innerHTML = `<span>${originCity}</span><span class="plan-item-route-arrow">→</span><span>${destCity}</span>`;
    top.append(route);
  }

  const pills = createElement("div", "plan-item-grid");

  const directionPill = createPill("方向", formatDirection(meta.direction), getDirectionIcon(meta.direction));
  directionPill.classList.add("pill-direction");
  pills.append(
    directionPill,
    createPill("时差", formatHours(meta.absoluteDifference), "⏱"),
    createPill("准备", formatDays(meta.prepDays), "📅"),
    createPill("恢复", formatDays(meta.recoveryDays), "🔄")
  );

  const content = createElement("pre", "plan-item-content", simplifyContent(item.content || ""));

  card.append(top, pills, content);
  return card;
}

function getDirectionIcon(direction) {
  return direction === "east" || direction === "west" ? "🧭" : "—";
}

function formatDate(raw) {
  if (!raw) {
    return "";
  }
  const date = new Date(raw);
  if (Number.isNaN(date.getTime())) {
    return raw;
  }
  const now = new Date();
  const diffMs = now.getTime() - date.getTime();
  const diffDays = Math.floor(diffMs / (1000 * 60 * 60 * 24));

  if (diffDays === 0 || diffDays === 1) {
    const timeText = date.toLocaleTimeString("zh-CN", { hour: "2-digit", minute: "2-digit", hour12: false });
    return `${diffDays === 0 ? "今天" : "昨天"} ${timeText}`;
  }
  if (diffDays < 7) {
    return `${diffDays} 天前`;
  }
  return date.toLocaleDateString("zh-CN", { month: "short", day: "numeric" });
}

function createPill(label, value, icon) {
  const node = createElement("div", "plan-pill");
  node.append(
    createElement("span", null, label),
    createElement("strong", null, icon ? `${icon} ${value}` : value)
  );
  return node;
}

function formatDirection(direction) {
  if (direction === "east") return "东行";
  if (direction === "west") return "西行";
  if (direction === "none") return "无明显时差";
  return "-";
}

function formatHours(value) {
  if (typeof value !== "number") return "-";
  return `${value.toFixed(1)}h`;
}

function formatDays(value) {
  if (typeof value !== "number") return "-";
  return `${value} 天`;
}

function simplifyContent(raw) {
  const lines = raw.split("\n").filter(Boolean);
  return lines.join("\n");
}

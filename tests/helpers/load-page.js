import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const projectRoot = resolve(dirname(fileURLToPath(import.meta.url)), "../..");

function installDom(htmlFile) {
  const html = readFileSync(resolve(projectRoot, htmlFile), "utf8");
  const bodyMatch = html.match(/<body[^>]*>([\s\S]*)<\/body>/);
  document.body.innerHTML = bodyMatch ? bodyMatch[1] : html;
}

export function stubSupabase(client) {
  window.supabase = {
    createClient: () => client,
  };
  return client;
}

export function createSupabaseStub(result) {
  const calls = { selects: [], orders: [], inserts: [] };
  const client = {
    calls,
    from(table) {
      calls.table = table;
      return {
        select(columns) {
          calls.selects.push(columns);
          return {
            order(column, options) {
              calls.orders.push([column, options]);
              return Promise.resolve(result);
            },
          };
        },
        insert(rows) {
          calls.inserts.push(rows);
          return Promise.resolve(result);
        },
      };
    },
  };
  return client;
}

export async function loadPlannerPage() {
  installDom("index.html");
  await import("../../app.js");
  return globalThis.timeShifterInternals;
}

export async function loadPlansPage() {
  installDom("plans.html");
  await import("../../plans.js");
  return globalThis.plansPageInternals;
}

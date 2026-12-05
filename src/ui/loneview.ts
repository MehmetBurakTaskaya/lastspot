import { PURE_IDS, STRATEGIES, type LoneResult } from '../sim';
import { clock, duration } from './format';

/** Rows are what the crowd does, columns what one driver does instead. */
export function renderLoneTable(table: HTMLTableElement, results: LoneResult[]) {
  table.replaceChildren();
  const caption = table.createCaption();
  caption.textContent = 'Average time for one driver, by their own rule and everybody else’s';

  const head = table.createTHead().insertRow();
  const corner = document.createElement('th');
  corner.scope = 'col';
  corner.textContent = 'Everyone else is';
  head.append(corner);
  for (const id of PURE_IDS) {
    const th = document.createElement('th');
    th.scope = 'col';
    th.textContent = `You are ${STRATEGIES[id].name.toLowerCase()}`;
    head.append(th);
  }

  const body = table.createTBody();
  for (const result of results) {
    const row = body.insertRow();
    const th = document.createElement('th');
    th.scope = 'row';
    th.textContent = STRATEGIES[result.crowd].name.toLowerCase();
    row.append(th);
    const own = PURE_IDS.indexOf(result.crowd);
    const best = result.cost.indexOf(Math.min(...result.cost));
    result.cost.forEach((cost, i) => {
      const cell = row.insertCell();
      const value = document.createElement('span');
      value.className = 'lone-value';
      value.textContent = clock(cost);
      cell.append(value);
      const note = document.createElement('span');
      note.className = 'lone-note';
      const delta = cost - result.cost[own];
      note.textContent =
        i === own ? 'like the rest' : `${delta < 0 ? '−' : '+'}${clock(Math.abs(delta))}`;
      cell.append(note);
      if (i === own) cell.dataset.own = '';
      if (i === best) cell.dataset.best = '';
    });
  }
}

/** The table in two or three sentences. */
export function loneSummary(results: LoneResult[]): string {
  if (results.length < PURE_IDS.length) return '';
  const name = (i: number) => STRATEGIES[PURE_IDS[i]].name.toLowerCase();
  const own = results.map((r) => r.cost[PURE_IDS.indexOf(r.crowd)]);
  const bestCrowd = own.indexOf(Math.min(...own));
  const bestReply = results.map((r) => r.cost.indexOf(Math.min(...r.cost)));
  const stable = PURE_IDS.map((_, i) => i).filter((i) => bestReply[i] === i);

  const parts: string[] = [];
  const reply = bestReply[bestCrowd];
  if (reply === bestCrowd) {
    parts.push(
      `A lot where everyone is ${name(bestCrowd)} is the cheapest of the four for its drivers (${duration(own[bestCrowd])} each), and nobody in it would gain by switching to another rule.`,
    );
  } else {
    const gain = own[bestCrowd] - results[bestCrowd].cost[reply];
    parts.push(
      `A lot where everyone is ${name(bestCrowd)} is the cheapest of the four for its drivers (${duration(own[bestCrowd])} each). But one driver who turns ${name(reply)} in that lot is done in ${duration(results[bestCrowd].cost[reply])}, ${duration(gain)} sooner than the rest.`,
    );
  }
  const others = stable.filter((i) => i !== bestCrowd);
  if (others.length > 0) {
    const i = others[0];
    parts.push(
      `The rule nobody can improve on by leaving it is ${name(i)}: once everyone follows it, every other rule costs the one who tries it more. Everyone then pays ${duration(own[i])}, ${duration(Math.abs(own[i] - own[bestCrowd]))} ${own[i] >= own[bestCrowd] ? 'more' : 'less'} than in the ${name(bestCrowd)} lot.`,
    );
  } else if (stable.length === 0) {
    parts.push(
      'None of the four rules is its own best reply here: whatever everyone does, a single driver does better with something else.',
    );
  }
  return parts.join(' ');
}

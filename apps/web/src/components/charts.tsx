import { useState } from 'react';
import { plural, shortDate, skillName } from '../lib/format';
import { layoutFlow } from '../lib/flow';
import { href } from '../lib/route';
import type { Dashboard, FlowStage, Waiting } from '../lib/types';
import { useSize } from './ui';

const H = 230;
const describe = (s: FlowStage) => `${s.label}: ${s.reached} reached, ${s.advanced} moved on, ${s.open} still here, ${s.closed} closed`;

export function PipelineFlow({ stages }: { stages: FlowStage[] }) {
  const { ref, width } = useSize<HTMLDivElement>();
  const [hover, setHover] = useState<number | null>(null);
  const compact = width > 0 && width < 520;
  const nodes = layoutFlow(stages, width, H);
  const max = Math.max(1, stages[0]?.reached ?? 1);
  const shown = hover === null ? null : stages[hover];
  return (
    <div ref={ref} className="flow">
      {compact ? (
        <ul className="flow-list">
          {stages.map((s) => (
            <li key={s.key} aria-label={describe(s)}>
              <span>{s.label}</span>
              <span className="flow-bar" aria-hidden="true">
                <i className="adv" style={{ width: `${(s.advanced / max) * 100}%` }} />
                <i className="open" style={{ width: `${(s.open / max) * 100}%` }} />
                <i className="closed" style={{ width: `${(s.closed / max) * 100}%` }} />
              </span>
              <b>{s.reached}</b>
            </li>
          ))}
        </ul>
      ) : width > 0 && (
        <>
          <div className="flow-labels" aria-hidden="true">
            {nodes.map((n) => <div key={n.stage.key} style={{ left: n.x }}><b>{n.stage.reached}</b><span>{n.stage.label}</span></div>)}
          </div>
          <svg width={width} height={H} onMouseLeave={() => setHover(null)}>
            {nodes.map((n, i) => (
              <g key={n.stage.key} className={hover !== null && hover !== i ? 'dim' : ''}>
                {n.closed && <path d={n.closed} className="rib-closed" />}
                {n.closed && <text x={n.fallX + 6} y={H - 1}>{n.stage.closed} closed</text>}
                {n.advanced && <path d={n.advanced} className="rib-adv" style={{ animationDelay: `${i * 90}ms` }} />}
                {n.stage.reached > 0 && <rect x={n.x} y={0} width={10} height={Math.max(n.h, 2)} rx={3} className="node" />}
                {n.openH > 0 && <rect x={n.x + 12} y={n.h - n.openH - n.stage.closed * (n.h / n.stage.reached) + 1} width={16} height={Math.max(n.openH - 2, 2)} rx={3} className="node-open" />}
                <rect
                  x={n.x - 6} y={0} width={Math.max(40, (nodes[1]?.x ?? width) - 4)} height={H} fill="transparent"
                  tabIndex={0} role="img" aria-label={describe(n.stage)}
                  onMouseEnter={() => setHover(i)} onFocus={() => setHover(i)} onBlur={() => setHover(null)}
                />
              </g>
            ))}
          </svg>
        </>
      )}
      <div className="legend">
        <span><i className="k adv" />Moved on</span>
        <span><i className="k open" />Still here</span>
        <span><i className="k closed" />Closed</span>
        {!compact && <span className="legend-note">{shown ? `${shown.label}: ${shown.advanced} moved on, ${shown.open} still here, ${shown.closed} closed` : 'Point at a stage for its numbers'}</span>}
      </div>
    </div>
  );
}

export function WeeklyBars({ weeks }: { weeks: Dashboard['weekly'] }) {
  const { ref, width } = useSize<HTMLDivElement>();
  const [hover, setHover] = useState<number | null>(null);
  const h = 190;
  const max = Math.max(2, ...weeks.flatMap((w) => [w.submitted, w.interviews]));
  const ticks = [...new Set([Math.ceil(max / 2), max])];
  const left = 20;
  const slot = (width - left) / weeks.length;
  const bar = Math.min(12, slot * 0.36);
  const recent = weeks.slice(-4);
  const total = (k: 'submitted' | 'interviews') => recent.reduce((n, w) => n + w[k], 0);
  const shown = hover === null ? { submitted: total('submitted'), interviews: total('interviews') } : weeks[hover]!;
  return (
    <div ref={ref} className="chart">
      <p className="readout" aria-live="off">
        <b>{plural(shown.submitted, 'application')}</b> and {plural(shown.interviews, 'interview')} {hover === null ? 'in the last 4 weeks' : `in the week of ${shortDate(weeks[hover]!.weekStart)}`}
      </p>
      {width > 0 && (
        <svg width={width} height={h + 22} onMouseLeave={() => setHover(null)}>
          {ticks.map((t) => (
            <g key={t}>
              <line x1={left} x2={width} y1={h - (t / max) * (h - 14)} y2={h - (t / max) * (h - 14)} className="grid" />
              <text x={0} y={h - (t / max) * (h - 14) + 4}>{t}</text>
            </g>
          ))}
          {weeks.map((w, i) => {
            const x = left + i * slot + slot / 2;
            const column = (n: number, x0: number, cls: string) => {
              const bh = (n / max) * (h - 14);
              const r = Math.min(4, bh, bar / 2);
              return bh > 0 && <path className={cls} d={`M${x0},${h} V${h - bh + r} Q${x0},${h - bh} ${x0 + r},${h - bh} H${x0 + bar - r} Q${x0 + bar},${h - bh} ${x0 + bar},${h - bh + r} V${h} Z`} />;
            };
            return (
              <g key={w.weekStart} className={hover !== null && hover !== i ? 'dim' : ''}>
                {column(w.submitted, x - bar - 1, 'bar')}
                {column(w.interviews, x + 1, 'bar second')}
                {(i % (width < 420 ? 4 : 2) === (weeks.length - 1) % 2) && <text x={left + i * slot + slot / 2} y={h + 16} textAnchor="middle">{shortDate(w.weekStart)}</text>}
                <rect x={left + i * slot} y={0} width={slot} height={h} fill="transparent" tabIndex={0} role="img" aria-label={`Week of ${shortDate(w.weekStart)}: ${w.submitted} submitted, ${w.interviews} interviews`} onMouseEnter={() => setHover(i)} onFocus={() => setHover(i)} onBlur={() => setHover(null)} />
              </g>
            );
          })}
          <line x1={left} x2={width} y1={h} y2={h} className="axis" />
        </svg>
      )}
      <div className="legend"><span><i className="k adv" />Sent</span><span><i className="k open" />Interviews</span></div>
    </div>
  );
}

// How long each submitted application has been quiet, against how long replies usually take.
export function WaitingBars({ rows, typical, followUp }: { rows: Waiting[]; typical: number | null; followUp: number }) {
  const [showAll, setShowAll] = useState(false);
  const max = Math.max(followUp * 1.5, (typical ?? 0) * 1.5, ...rows.map((r) => r.days));
  const late = rows.some((r) => r.days >= followUp);
  return (
    <>
      <ul className="waits">
        {(showAll ? rows : rows.slice(0, 5)).map((r) => (
          <li key={r.id}>
            <a href={href('pipeline', r.id)}>
              <span><b>{r.companyName}</b><small>{r.title}</small></span>
              <strong>{r.days === 0 ? 'Today' : plural(r.days, 'day')}</strong>
              <span className="track" aria-hidden="true">
                <i className={r.days >= followUp ? 'gap' : 'have'} style={{ width: `${(r.days / max) * 100}%` }} />
                {typical !== null && <u style={{ left: `${(typical / max) * 100}%` }} />}
              </span>
            </a>
          </li>
        ))}
      </ul>
      {rows.length > 5 && <button className="more" aria-expanded={showAll} onClick={() => setShowAll(!showAll)}>{showAll ? 'Show fewer' : `Show ${rows.length - 5} more`}</button>}
      <div className="legend">
        {typical !== null && <span><i className="k tick" />Replies usually take {plural(typical, 'day')}</span>}
        {late && <span><i className="k gap" />Worth a follow-up</span>}
      </div>
    </>
  );
}

export function SkillDemand({ skills }: { skills: Dashboard['skillDemand'] }) {
  const max = Math.max(1, ...skills.map((s) => s.postings));
  return (
    <>
      <ul className="hbars">
        {skills.map((s) => (
          <li key={s.name}><a href={href('opportunities', null, s.name)} title={`See the ${plural(s.postings, 'posting')} that mention ${skillName(s.name)}`}>
            <span>{skillName(s.name)}</span>
            <span className="hbar"><i className={s.have ? 'have' : 'gap'} style={{ width: `${(s.postings / max) * 100}%` }} /></span>
            <b>{s.postings}<span className="sr"> postings, {s.have ? 'on your profile' : 'not on your profile'}</span></b>
          </a></li>
        ))}
      </ul>
      <div className="legend"><span><i className="k adv" />On your profile</span><span><i className="k gap" />Not on your profile</span></div>
    </>
  );
}

// SPDX-License-Identifier: AGPL-3.0-or-later
// Fourteen whiteboard templates with plain Australian English examples suited to any office, trade,
// or shop, and live schematic SVG previews generated directly from each template's layout.

import type { CanvasEdge, CanvasNode } from '../../../../../shared/project-canvas';
import { bounds } from '../geometry';
import {
  createFrameNode,
  createFreeTextNode,
  createShapeNode,
  createTableNode,
  isFrame,
  isShape,
  isSticky,
  isTable,
  nodeMeta,
  type ShapeKind,
} from './model';
import { shapeGeometry } from './shapes';

export type TemplateCategory = 'Workshops' | 'Diagrams' | 'Planning' | 'Strategy';

export interface WhiteboardTemplate {
  id: string;
  name: string;
  category: TemplateCategory;
  summary: string;
  build(makeId: () => string): { nodes: CanvasNode[]; edges: CanvasEdge[] };
}

function sticky(id: string, text: string, x: number, y: number, color = '3', width = 220, height = 132): CanvasNode {
  return { id, type: 'text', text, x, y, width, height, color, nvSticky: true };
}

function edge(
  id: string,
  fromNode: string,
  toNode: string,
  opts: { fromSide?: 'top' | 'right' | 'bottom' | 'left'; toSide?: 'top' | 'right' | 'bottom' | 'left'; label?: string; line?: 'curved' | 'straight' | 'elbow'; color?: string; dashed?: boolean } = {},
): CanvasEdge {
  return {
    id,
    fromNode,
    toNode,
    ...(opts.fromSide ? { fromSide: opts.fromSide } : {}),
    ...(opts.toSide ? { toSide: opts.toSide } : {}),
    ...(opts.label ? { label: opts.label } : {}),
    ...(opts.color ? { color: opts.color } : {}),
    ...(opts.line && opts.line !== 'curved' ? { nvLine: opts.line } : {}),
    ...(opts.dashed ? { nvDash: true } : {}),
    ironleaf: {
      ...(opts.line ? { line: opts.line } : {}),
      ...(opts.dashed ? { dashed: true } : {}),
      toEnd: 'arrow',
      fromEnd: 'none',
    },
  };
}

export const WHITEBOARD_TEMPLATES: WhiteboardTemplate[] = [
  {
    id: 'brainstorm',
    name: 'Brainstorm',
    category: 'Workshops',
    summary: 'Gather rough ideas fast, group themes, and vote on the best ones.',
    build(id) {
      const f1 = createFrameNode(id(), '1. Question and rules', { x: 0, y: 0, width: 340, height: 500 }, { order: 1, color: '5' });
      const f2 = createFrameNode(id(), '2. All ideas', { x: 380, y: 0, width: 520, height: 500 }, { order: 2, color: '3' });
      const f3 = createFrameNode(id(), '3. Top picks', { x: 940, y: 0, width: 340, height: 500 }, { order: 3, color: '4' });
      const promptCard = createShapeNode(id(), 'rounded', { x: 24, y: 36, width: 292, height: 112 }, { text: 'How can we cut waiting time for new bookings?', fill: '5', fillMode: 'soft', stroke: '5', textAlign: 'left' });
      const rules = createFreeTextNode(id(), { x: 24, y: 176 }, { text: 'Ground rules\n• Share rough ideas\n• Build on each other\n• Vote when time is up', width: 290, height: 140, textSize: 'm' });
      const s1 = sticky(id(), 'Text a short checklist the day before', 404, 36, '3');
      const s2 = sticky(id(), 'Keep common quotes ready to send', 652, 36, '3');
      const s3 = sticky(id(), 'Put hours and fees on one clear page', 404, 192, '2');
      const s4 = sticky(id(), 'Have one person greet every arrival', 652, 192, '5');
      const s5 = sticky(id(), 'Check in with new clients on day three', 404, 348, '6');
      const s6 = sticky(id(), 'Replace three forms with one short sheet', 652, 348, '3');
      const pick1 = sticky(id(), 'Try the one-page form on Monday', 964, 36, '4', 292, 132);
      const pick2 = sticky(id(), 'Send reminder texts the day before', 964, 192, '4', 292, 132);
      return {
        nodes: [f1, f2, f3, promptCard, rules, s1, s2, s3, s4, s5, s6, pick1, pick2],
        edges: [edge(id(), f2.id, f3.id, { fromSide: 'right', toSide: 'left', line: 'straight', label: 'Dot vote' })],
      };
    },
  },
  {
    id: 'retrospective',
    name: 'Retrospective',
    category: 'Workshops',
    summary: 'Look back at what worked, what slowed you down, and agree next steps.',
    build(id) {
      const f1 = createFrameNode(id(), 'What went well', { x: 0, y: 0, width: 320, height: 420 }, { order: 1, color: '4' });
      const f2 = createFrameNode(id(), 'What slowed us down', { x: 360, y: 0, width: 320, height: 420 }, { order: 2, color: '1' });
      const f3 = createFrameNode(id(), 'What to try next', { x: 720, y: 0, width: 320, height: 420 }, { order: 3, color: '5' });
      const f4 = createFrameNode(id(), 'Agreed actions', { x: 0, y: 472, width: 1040, height: 172 }, { order: 4, color: '6' });
      const n1 = sticky(id(), 'Five-minute morning check-in kept everyone clear', 24, 36, '4', 272, 128);
      const n2 = sticky(id(), 'Double-checking orders caught two mistakes early', 24, 184, '4', 272, 128);
      const n3 = sticky(id(), 'Last-minute job changes arrived mid-week', 384, 36, '1', 272, 128);
      const n4 = sticky(id(), 'Waiting two days for stock from the supplier', 384, 184, '2', 272, 128);
      const n5 = sticky(id(), 'Lock in weekly jobs by Tuesday midday', 744, 36, '5', 272, 128);
      const n6 = sticky(id(), 'Keep a short setup checklist at the counter', 744, 184, '5', 272, 128);
      const tbl = createTableNode(
        id(),
        { x: 24, y: 504 },
        [
          ['Action', 'Owner', 'Due', 'Status'],
          ['Set Tuesday cut-off for job changes', 'Alex', 'Wednesday', 'Open'],
          ['Order backup stock every Thursday', 'Sam', 'Friday', 'Open'],
        ],
        { width: 992 },
      );
      return { nodes: [f1, f2, f3, f4, n1, n2, n3, n4, n5, n6, tbl], edges: [] };
    },
  },
  {
    id: 'flowchart',
    name: 'Flowchart',
    category: 'Diagrams',
    summary: 'Map a process step by step with decision points and clear outcomes.',
    build(id) {
      const f = createFrameNode(id(), 'Quote approval flow', { x: 0, y: 0, width: 1040, height: 500 }, { order: 1, color: '5' });
      const start = createShapeNode(id(), 'pill', { x: 40, y: 204, width: 164, height: 72 }, { text: 'Quote request', fill: '4', stroke: '4' });
      const check = createShapeNode(id(), 'rounded', { x: 260, y: 192, width: 184, height: 96 }, { text: 'Check stock and cost', fill: '5', stroke: '5' });
      const decision = createShapeNode(id(), 'diamond', { x: 500, y: 170, width: 180, height: 140 }, { text: 'Over $5,000?', fill: '3', stroke: '3' });
      const fast = createShapeNode(id(), 'rounded', { x: 750, y: 52, width: 220, height: 88 }, { text: 'Manager approves', fill: '4', stroke: '4' });
      const review = createShapeNode(id(), 'rounded', { x: 750, y: 340, width: 220, height: 88 }, { text: 'Owner signs off', fill: '2', stroke: '2' });
      const done = createShapeNode(id(), 'pill', { x: 780, y: 204, width: 164, height: 72 }, { text: 'Send quote', fill: '6', stroke: '6' });
      return {
        nodes: [f, start, check, decision, fast, review, done],
        edges: [
          edge(id(), start.id, check.id, { fromSide: 'right', toSide: 'left', line: 'straight' }),
          edge(id(), check.id, decision.id, { fromSide: 'right', toSide: 'left', line: 'straight' }),
          edge(id(), decision.id, fast.id, { fromSide: 'top', toSide: 'left', line: 'elbow', label: 'No' }),
          edge(id(), decision.id, review.id, { fromSide: 'bottom', toSide: 'left', line: 'elbow', label: 'Yes' }),
          edge(id(), fast.id, done.id, { fromSide: 'bottom', toSide: 'top', line: 'straight' }),
          edge(id(), review.id, done.id, { fromSide: 'top', toSide: 'bottom', line: 'straight' }),
        ],
      };
    },
  },
  {
    id: 'process-lanes',
    name: 'Process with lanes',
    category: 'Diagrams',
    summary: 'Show hand-offs across people or departments in clear rows.',
    build(id) {
      const l1 = createFrameNode(id(), 'Customer', { x: 0, y: 0, width: 1080, height: 172 }, { order: 1, color: '5' });
      const l2 = createFrameNode(id(), 'Workshop', { x: 0, y: 212, width: 1080, height: 172 }, { order: 2, color: '3' });
      const l3 = createFrameNode(id(), 'Accounts', { x: 0, y: 424, width: 1080, height: 172 }, { order: 3, color: '4' });
      const c1 = createShapeNode(id(), 'pill', { x: 36, y: 48, width: 180, height: 76 }, { text: 'Place order', fill: '5', stroke: '5' });
      const o1 = createShapeNode(id(), 'rounded', { x: 270, y: 260, width: 204, height: 76 }, { text: 'Check stock and book', fill: '3', stroke: '3' });
      const f1 = createShapeNode(id(), 'rounded', { x: 530, y: 472, width: 204, height: 76 }, { text: 'Send invoice', fill: '4', stroke: '4' });
      const o2 = createShapeNode(id(), 'rounded', { x: 530, y: 260, width: 204, height: 76 }, { text: 'Pack and send', fill: '3', stroke: '3' });
      const c2 = createShapeNode(id(), 'pill', { x: 820, y: 48, width: 210, height: 76 }, { text: 'Receive delivery', fill: '5', stroke: '5' });
      return {
        nodes: [l1, l2, l3, c1, o1, f1, o2, c2],
        edges: [
          edge(id(), c1.id, o1.id, { fromSide: 'bottom', toSide: 'left', line: 'elbow' }),
          edge(id(), o1.id, o2.id, { fromSide: 'right', toSide: 'left', line: 'straight' }),
          edge(id(), o1.id, f1.id, { fromSide: 'bottom', toSide: 'left', line: 'elbow' }),
          edge(id(), o2.id, c2.id, { fromSide: 'right', toSide: 'bottom', line: 'elbow' }),
        ],
      };
    },
  },
  {
    id: 'org-chart',
    name: 'Org chart',
    category: 'Diagrams',
    summary: 'Show reporting lines, roles, and team structure at a glance.',
    build(id) {
      const f = createFrameNode(id(), 'Team structure', { x: 0, y: 0, width: 1020, height: 500 }, { order: 1, color: '5' });
      const top = createShapeNode(id(), 'rounded', { x: 390, y: 36, width: 240, height: 84 }, { text: 'General Manager\nJordan Patel', fill: '5', stroke: '5' });
      const l1 = createShapeNode(id(), 'rounded', { x: 60, y: 192, width: 240, height: 84 }, { text: 'Sales and Service\nCasey Nguyen', fill: '6', stroke: '6' });
      const l2 = createShapeNode(id(), 'rounded', { x: 390, y: 192, width: 240, height: 84 }, { text: 'Operations\nTaylor Brooks', fill: '4', stroke: '4' });
      const l3 = createShapeNode(id(), 'rounded', { x: 720, y: 192, width: 240, height: 84 }, { text: 'Finance and Admin\nMorgan Reid', fill: '2', stroke: '2' });
      const r1 = createShapeNode(id(), 'rectangle', { x: 40, y: 356, width: 132, height: 72 }, { text: 'Front desk', fill: 'surface', stroke: '6' });
      const r2 = createShapeNode(id(), 'rectangle', { x: 192, y: 356, width: 132, height: 72 }, { text: 'Quotes', fill: 'surface', stroke: '6' });
      const r3 = createShapeNode(id(), 'rectangle', { x: 370, y: 356, width: 132, height: 72 }, { text: 'Workshop', fill: 'surface', stroke: '4' });
      const r4 = createShapeNode(id(), 'rectangle', { x: 522, y: 356, width: 132, height: 72 }, { text: 'Deliveries', fill: 'surface', stroke: '4' });
      const r5 = createShapeNode(id(), 'rectangle', { x: 720, y: 356, width: 240, height: 72 }, { text: 'Accounts and Payroll', fill: 'surface', stroke: '2' });
      return {
        nodes: [f, top, l1, l2, l3, r1, r2, r3, r4, r5],
        edges: [
          edge(id(), top.id, l1.id, { fromSide: 'bottom', toSide: 'top', line: 'elbow' }),
          edge(id(), top.id, l2.id, { fromSide: 'bottom', toSide: 'top', line: 'elbow' }),
          edge(id(), top.id, l3.id, { fromSide: 'bottom', toSide: 'top', line: 'elbow' }),
          edge(id(), l1.id, r1.id, { fromSide: 'bottom', toSide: 'top', line: 'elbow' }),
          edge(id(), l1.id, r2.id, { fromSide: 'bottom', toSide: 'top', line: 'elbow' }),
          edge(id(), l2.id, r3.id, { fromSide: 'bottom', toSide: 'top', line: 'elbow' }),
          edge(id(), l2.id, r4.id, { fromSide: 'bottom', toSide: 'top', line: 'elbow' }),
          edge(id(), l3.id, r5.id, { fromSide: 'bottom', toSide: 'top', line: 'elbow' }),
        ],
      };
    },
  },
  {
    id: 'mind-map',
    name: 'Mind map',
    category: 'Diagrams',
    summary: 'Branch out from a central idea into themes and quick notes.',
    build(id) {
      const f = createFrameNode(id(), 'Event plan map', { x: 0, y: 0, width: 1120, height: 600 }, { order: 1, color: '6' });
      const core = createShapeNode(id(), 'pill', { x: 440, y: 252, width: 240, height: 92 }, { text: 'Spring Open Day', fill: '6', stroke: '6', textSize: 'l' });
      const b1 = createShapeNode(id(), 'rounded', { x: 140, y: 72, width: 190, height: 70 }, { text: 'Guests', fill: '5', stroke: '5' });
      const b2 = createShapeNode(id(), 'rounded', { x: 140, y: 444, width: 190, height: 70 }, { text: 'Offers', fill: '3', stroke: '3' });
      const b3 = createShapeNode(id(), 'rounded', { x: 790, y: 72, width: 190, height: 70 }, { text: 'Promotion', fill: '4', stroke: '4' });
      const b4 = createShapeNode(id(), 'rounded', { x: 790, y: 444, width: 190, height: 70 }, { text: 'On the day', fill: '2', stroke: '2' });
      const l1 = sticky(id(), 'Invite regular customers and neighbours', 24, 188, '5', 220, 96);
      const l2 = sticky(id(), 'Two clear deals on the front sign', 24, 320, '3', 220, 96);
      const l3 = sticky(id(), 'Window posters, email, and local paper', 876, 188, '4', 220, 96);
      const l4 = sticky(id(), 'Staff roster, coffee cart, and signs', 876, 320, '2', 220, 96);
      return {
        nodes: [f, core, b1, b2, b3, b4, l1, l2, l3, l4],
        edges: [
          edge(id(), core.id, b1.id, { fromSide: 'left', toSide: 'right', color: '5' }),
          edge(id(), core.id, b2.id, { fromSide: 'left', toSide: 'right', color: '3' }),
          edge(id(), core.id, b3.id, { fromSide: 'right', toSide: 'left', color: '4' }),
          edge(id(), core.id, b4.id, { fromSide: 'right', toSide: 'left', color: '2' }),
          edge(id(), b1.id, l1.id, { fromSide: 'bottom', toSide: 'top', color: '5' }),
          edge(id(), b2.id, l2.id, { fromSide: 'top', toSide: 'bottom', color: '3' }),
          edge(id(), b3.id, l3.id, { fromSide: 'bottom', toSide: 'top', color: '4' }),
          edge(id(), b4.id, l4.id, { fromSide: 'top', toSide: 'bottom', color: '2' }),
        ],
      };
    },
  },
  {
    id: 'customer-journey',
    name: 'Customer journey',
    category: 'Strategy',
    summary: 'Trace each step a customer takes to spot snags and easy wins.',
    build(id) {
      const stages = ['Find us', 'Ask for quote', 'Book in', 'First visit', 'Return'];
      const colours = ['5', '6', '3', '4', '2'];
      const frames = stages.map((label, i) =>
        createFrameNode(id(), `${i + 1}. ${label}`, { x: i * 270, y: 0, width: 250, height: 500 }, { order: i + 1, color: colours[i] }),
      );
      const goals = [
        'See services and prices quickly',
        'Get a clear price with no surprises',
        'Pick a day and time that suits',
        'Get the job done right on time',
        'Come back and tell a friend',
      ];
      const friction = [
        'Hard to tell what is included',
        'Slow reply to phone messages',
        'Not sure what to bring along',
        'Wait at the counter on arrival',
        'No follow-up after the job',
      ];
      const ideas = [
        'Show sample prices on one page',
        'Reply to every call the same day',
        'Text a reminder the night before',
        'Greet people within a minute',
        'Send a quick check-in a week later',
      ];
      const cards: CanvasNode[] = [];
      for (let i = 0; i < stages.length; i++) {
        const x = i * 270 + 18;
        cards.push(sticky(id(), `Goal: ${goals[i]}`, x, 34, '5', 214, 128));
        cards.push(sticky(id(), `Snag: ${friction[i]}`, x, 182, '1', 214, 128));
        cards.push(sticky(id(), `Idea: ${ideas[i]}`, x, 330, '4', 214, 128));
      }
      return { nodes: [...frames, ...cards], edges: [] };
    },
  },
  {
    id: 'swot',
    name: 'SWOT',
    category: 'Strategy',
    summary: 'Weigh strengths, weaknesses, opportunities, and threats side by side.',
    build(id) {
      const s = createFrameNode(id(), 'Strengths', { x: 0, y: 0, width: 460, height: 220 }, { order: 1, color: '4' });
      const w = createFrameNode(id(), 'Weaknesses', { x: 500, y: 0, width: 460, height: 220 }, { order: 2, color: '2' });
      const o = createFrameNode(id(), 'Opportunities', { x: 0, y: 268, width: 460, height: 220 }, { order: 3, color: '5' });
      const t = createFrameNode(id(), 'Threats', { x: 500, y: 268, width: 460, height: 220 }, { order: 4, color: '1' });
      return {
        nodes: [
          s, w, o, t,
          sticky(id(), 'Friendly crew with strong local word of mouth', 24, 36, '4', 196, 132),
          sticky(id(), 'Fast turnaround on urgent jobs', 240, 36, '4', 196, 132),
          sticky(id(), 'Busy front desk during Monday rush', 524, 36, '2', 196, 132),
          sticky(id(), 'Stock room gets tight in peak season', 740, 36, '2', 196, 132),
          sticky(id(), 'Weekend workshops with local partners', 24, 304, '5', 196, 132),
          sticky(id(), 'Regular service plans for repeat clients', 240, 304, '5', 196, 132),
          sticky(id(), 'Rising supplier and freight costs', 524, 304, '1', 196, 132),
          sticky(id(), 'New competitor opening two suburbs over', 740, 304, '1', 196, 132),
        ],
        edges: [],
      };
    },
  },
  {
    id: 'kanban',
    name: 'Kanban',
    category: 'Planning',
    summary: 'Track jobs across To do, Ready, In progress, Waiting, and Done.',
    build(id) {
      const cols = [
        { label: 'To do', color: '6', items: ['Restock display shelves', 'Update price list'] },
        { label: 'Ready', color: '5', items: ['Book van service', 'Order winter uniforms'] },
        { label: 'In progress', color: '3', items: ['Fit cabinets at Oak St', 'Send May invoices'] },
        { label: 'Waiting', color: '2', items: ['Council permit for patio'] },
        { label: 'Done', color: '4', items: ['Clean workshop and check tools'] },
      ];
      const nodes: CanvasNode[] = [];
      cols.forEach((col, i) => {
        const x = i * 280;
        nodes.push(createFrameNode(id(), col.label, { x, y: 0, width: 256, height: 420 }, { order: i + 1, color: col.color }));
        col.items.forEach((text, j) => {
          nodes.push(sticky(id(), text, x + 18, 36 + j * 144, col.color, 220, 124));
        });
      });
      return { nodes, edges: [] };
    },
  },
  {
    id: 'project-timeline',
    name: 'Project timeline',
    category: 'Planning',
    summary: 'Lay out stages, dates, and deliverables along a clear timeline.',
    build(id) {
      const f1 = createFrameNode(id(), 'Stage 1 · Plan', { x: 0, y: 0, width: 320, height: 300 }, { order: 1, color: '5' });
      const f2 = createFrameNode(id(), 'Stage 2 · Fit-out', { x: 360, y: 0, width: 320, height: 300 }, { order: 2, color: '3' });
      const f3 = createFrameNode(id(), 'Stage 3 · Open', { x: 720, y: 0, width: 320, height: 300 }, { order: 3, color: '4' });
      const m1 = createShapeNode(id(), 'arrow', { x: 24, y: 36, width: 272, height: 76 }, { text: 'Weeks 1–2 · Plan', fill: '5', stroke: '5' });
      const m2 = createShapeNode(id(), 'arrow', { x: 384, y: 36, width: 272, height: 76 }, { text: 'Weeks 3–6 · Fit-out', fill: '3', stroke: '3' });
      const m3 = createShapeNode(id(), 'arrow', { x: 744, y: 36, width: 272, height: 76 }, { text: 'Weeks 7–8 · Open', fill: '4', stroke: '4' });
      const d1 = sticky(id(), 'Measure space and approve trade quotes', 24, 140, '5', 272, 112);
      const d2 = sticky(id(), 'Finish electrical, shelving, and paint', 384, 140, '3', 272, 112);
      const d3 = sticky(id(), 'Stock shelves, train staff, open doors', 744, 140, '4', 272, 112);
      const dates = createTableNode(
        id(),
        { x: 0, y: 348 },
        [
          ['Milestone', 'Target date', 'Owner', 'Status'],
          ['Quotes approved', 'Week 2 Friday', 'Alex', 'On track'],
          ['Fit-out finished', 'Week 6 Wednesday', 'Sam', 'On track'],
          ['Doors open', 'Week 8 Monday', 'Jordan', 'Planned'],
        ],
        { width: 1040 },
      );
      return {
        nodes: [f1, f2, f3, m1, m2, m3, d1, d2, d3, dates],
        edges: [
          edge(id(), m1.id, m2.id, { fromSide: 'right', toSide: 'left', line: 'straight' }),
          edge(id(), m2.id, m3.id, { fromSide: 'right', toSide: 'left', line: 'straight' }),
        ],
      };
    },
  },
  {
    id: 'meeting-agenda',
    name: 'Meeting agenda',
    category: 'Planning',
    summary: 'Run focused meetings with timed topics, decisions, and next steps.',
    build(id) {
      const f1 = createFrameNode(id(), 'Agenda and timing', { x: 0, y: 0, width: 540, height: 300 }, { order: 1, color: '5' });
      const f2 = createFrameNode(id(), 'Key decisions', { x: 580, y: 0, width: 420, height: 300 }, { order: 2, color: '4' });
      const f3 = createFrameNode(id(), 'Next actions', { x: 0, y: 348, width: 1000, height: 212 }, { order: 3, color: '3' });
      const agenda = createTableNode(
        id(),
        { x: 24, y: 36 },
        [
          ['Topic', 'Lead', 'Minutes'],
          ['Last week’s wins and snags', 'All', '10'],
          ['This week’s jobs and roster', 'Casey', '15'],
          ['Orders and follow-ups', 'Taylor', '10'],
        ],
        { width: 492 },
      );
      const dec1 = sticky(id(), 'Open at 7:30 am on Saturdays from next month', 604, 36, '4', 372, 112);
      const dec2 = sticky(id(), 'Keep Monday meetings to 30 minutes sharp', 604, 166, '4', 372, 112);
      const act1 = sticky(id(), 'Send updated roster: Alex (Thu)', 24, 384, '3', 300, 128);
      const act2 = sticky(id(), 'Confirm supplier delivery: Sam (Fri)', 348, 384, '3', 300, 128);
      const act3 = sticky(id(), 'Print new counter signs: Morgan (Mon)', 672, 384, '3', 300, 128);
      return { nodes: [f1, f2, f3, agenda, dec1, dec2, act1, act2, act3], edges: [] };
    },
  },
  {
    id: 'decision-matrix',
    name: 'Decision matrix',
    category: 'Strategy',
    summary: 'Score options side by side against weighted criteria before deciding.',
    build(id) {
      const f = createFrameNode(id(), 'Options comparison', { x: 0, y: 0, width: 1040, height: 472 }, { order: 1, color: '6' });
      const title = createFreeTextNode(id(), { x: 24, y: 24 }, { text: 'Decision: Choose our new warehouse layout', width: 680, height: 48, textSize: 'xl', bold: true });
      const matrix = createTableNode(
        id(),
        { x: 24, y: 88 },
        [
          ['Criterion', 'Weight', 'Option A (Expand)', 'Option B (Relocate)', 'Option C (Split)'],
          ['Total 3-year cost', '30%', '4', '3', '2'],
          ['Delivery speed', '25%', '3', '5', '4'],
          ['Disruption to staff', '25%', '4', '2', '3'],
          ['Room to grow', '20%', '2', '5', '4'],
          ['Weighted total', '100%', '3.35', '3.65', '3.15'],
        ],
        { width: 992 },
      );
      const rec = createShapeNode(id(), 'rounded', { x: 24, y: 332, width: 992, height: 104 }, { text: 'Recommendation: Option B scores highest on speed and room to grow. Ease the move by staging it over two weekends.', fill: '4', stroke: '4', textAlign: 'left' });
      return { nodes: [f, title, matrix, rec], edges: [] };
    },
  },
  {
    id: 'floor-plan',
    name: 'Floor plan',
    category: 'Planning',
    summary: 'Sketch rooms, work zones, and walkways to plan a physical space.',
    build(id) {
      const shell = createFrameNode(id(), 'Floor plan (Ground level)', { x: 0, y: 0, width: 980, height: 620 }, { order: 1, color: '5' });
      const reception = createShapeNode(id(), 'rectangle', { x: 32, y: 32, width: 260, height: 190 }, { text: 'Front counter\n4.5 m × 3.5 m', fill: '5', stroke: '5' });
      const meeting = createShapeNode(id(), 'rectangle', { x: 312, y: 32, width: 320, height: 190 }, { text: 'Meeting room\n8 seats · Whiteboard wall', fill: '6', stroke: '6' });
      const kitchen = createShapeNode(id(), 'rectangle', { x: 652, y: 32, width: 296, height: 190 }, { text: 'Kitchen and break area', fill: '3', stroke: '3' });
      const quiet = createShapeNode(id(), 'rectangle', { x: 32, y: 300, width: 520, height: 288 }, { text: 'Main work area\n12 benches · Clear aisle', fill: '4', stroke: '4' });
      const workshop = createShapeNode(id(), 'rectangle', { x: 572, y: 300, width: 376, height: 180 }, { text: 'Packing and work tables', fill: '2', stroke: '2' });
      const store = createShapeNode(id(), 'rectangle', { x: 572, y: 496, width: 376, height: 92 }, { text: 'Storage and supplies', fill: 'surface', stroke: 'default', strokeStyle: 'dashed' });
      const hall = createFreeTextNode(id(), { x: 320, y: 242 }, { text: '← Main walkway (1.8 m clear) →', width: 340, height: 40, textSize: 'm', textAlign: 'centre' });
      return { nodes: [shell, reception, meeting, kitchen, quiet, workshop, store, hall], edges: [] };
    },
  },
  {
    id: 'weekly-plan',
    name: 'Weekly plan',
    category: 'Planning',
    summary: 'Plan Monday to Friday focus blocks alongside your top three goals.',
    build(id) {
      const days = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday'];
      const colours = ['5', '5', '3', '4', '6'];
      const tasks = [
        ['Morning check-in', 'Send quotes for new jobs'],
        ['Main site work', 'Supplier order at 2 pm'],
        ['Customer follow-up calls', 'Update job schedule'],
        ['Final checks and tidy', 'Pack gear for Friday'],
        ['Deliveries and handover', 'Wrap-up and invoices'],
      ];
      const nodes: CanvasNode[] = [];
      days.forEach((day, i) => {
        const x = i * 252;
        nodes.push(createFrameNode(id(), day, { x, y: 0, width: 232, height: 360 }, { order: i + 1, color: colours[i] }));
        tasks[i].forEach((t, j) => {
          nodes.push(sticky(id(), t, x + 16, 36 + j * 144, colours[i], 200, 124));
        });
      });
      const focus = createFrameNode(id(), 'Top three goals for the week', { x: 0, y: 408, width: 1240, height: 188 }, { order: 6, color: '2' });
      nodes.push(
        focus,
        sticky(id(), '1. All quotes sent within 24 hours', 20, 440, '2', 380, 124),
        sticky(id(), '2. Thursday jobs checked and signed off', 428, 440, '2', 380, 124),
        sticky(id(), '3. Next week’s roster shared by 4 pm Friday', 836, 440, '2', 380, 124),
      );
      return { nodes, edges: [] };
    },
  },
];

export function templateById(id: string): WhiteboardTemplate | undefined {
  return WHITEBOARD_TEMPLATES.find((t) => t.id === id);
}

/** Deterministic ID generator for building crisp template previews. */
function previewIds(): () => string {
  let n = 0;
  return () => `p${++n}`;
}

export interface PreviewItem {
  kind: 'frame' | 'shape' | 'sticky' | 'table' | 'text' | 'card';
  x: number;
  y: number;
  width: number;
  height: number;
  color?: string;
  shape?: ShapeKind;
  path?: string;
  rows?: number;
  cols?: number;
  hasLabel?: boolean;
}

export interface PreviewEdge {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  color?: string;
  dashed?: boolean;
}

export interface TemplatePreview {
  viewBox: string;
  items: PreviewItem[];
  edges: PreviewEdge[];
}

const previewCache = new Map<string, TemplatePreview>();

function previewAnchor(n: CanvasNode, side: 'top' | 'right' | 'bottom' | 'left'): { x: number; y: number } {
  if (side === 'top') return { x: n.x + n.width / 2, y: n.y };
  if (side === 'bottom') return { x: n.x + n.width / 2, y: n.y + n.height };
  if (side === 'left') return { x: n.x, y: n.y + n.height / 2 };
  return { x: n.x + n.width, y: n.y + n.height / 2 };
}

function previewFacing(a: CanvasNode, b: CanvasNode): 'top' | 'right' | 'bottom' | 'left' {
  const dx = (b.x + b.width / 2) - (a.x + a.width / 2);
  const dy = (b.y + b.height / 2) - (a.y + a.height / 2);
  return Math.abs(dx) >= Math.abs(dy) ? (dx >= 0 ? 'right' : 'left') : dy >= 0 ? 'bottom' : 'top';
}

/** Builds a rich colourful SVG preview directly from any whiteboard's nodes and edges (built-in or saved). */
export function boardPreview(nodes: CanvasNode[], edges: CanvasEdge[]): TemplatePreview {
  const visible = nodes.filter((n) => (n.type as string) !== 'nv-ink');
  if (!visible.length) {
    return { viewBox: '0 0 400 240', items: [], edges: [] };
  }
  const byId = new Map(visible.map((n) => [n.id, n]));
  const box = bounds(visible);
  const pad = Math.max(36, Math.round(Math.max(box.width, box.height) * 0.04));
  const viewBox = `${Math.floor(box.x - pad)} ${Math.floor(box.y - pad)} ${Math.ceil(box.width + pad * 2)} ${Math.ceil(box.height + pad * 2)}`;

  // Draw frames first so cards and shapes layer cleanly on top.
  const ordered = [
    ...visible.filter((n) => isFrame(n) || n.type === 'group'),
    ...visible.filter((n) => !isFrame(n) && n.type !== 'group'),
  ];

  const items: PreviewItem[] = ordered.map((n) => {
    const m = nodeMeta(n);
    if (isFrame(n) || n.type === 'group') {
      return {
        kind: 'frame',
        x: n.x,
        y: n.y,
        width: n.width,
        height: n.height,
        color: n.color,
        hasLabel: !!n.label,
      };
    }
    if (isShape(n)) {
      const s = m?.shape ?? 'rectangle';
      const fill = m?.fill && m.fill !== 'surface' && m.fill !== 'none' ? m.fill : n.color;
      return {
        kind: 'shape',
        x: n.x,
        y: n.y,
        width: n.width,
        height: n.height,
        color: fill,
        shape: s,
        path: shapeGeometry(s, n.width, n.height, 4).body,
      };
    }
    if (isTable(n)) {
      const rows = m?.table?.rows ?? [];
      return {
        kind: 'table',
        x: n.x,
        y: n.y,
        width: n.width,
        height: n.height,
        color: n.color,
        rows: Math.max(2, Math.min(5, rows.length || 3)),
        cols: Math.max(2, Math.min(5, rows[0]?.length || 3)),
      };
    }
    if (isSticky(n)) {
      return { kind: 'sticky', x: n.x, y: n.y, width: n.width, height: n.height, color: n.color ?? '3' };
    }
    return {
      kind: m?.kind === 'freetext' ? 'text' : 'card',
      x: n.x,
      y: n.y,
      width: n.width,
      height: n.height,
      color: n.color,
    };
  });

  const lines: PreviewEdge[] = edges
    .map((e) => {
      const a = byId.get(e.fromNode);
      const b = byId.get(e.toNode);
      if (!a || !b) return null;
      const fs = e.fromSide ?? previewFacing(a, b);
      const ts = e.toSide ?? previewFacing(b, a);
      const p1 = previewAnchor(a, fs);
      const p2 = previewAnchor(b, ts);
      return {
        x1: p1.x,
        y1: p1.y,
        x2: p2.x,
        y2: p2.y,
        color: e.color,
        dashed: e.nvDash === true || (e.ironleaf as { dashed?: boolean } | undefined)?.dashed === true,
      };
    })
    .filter((x): x is NonNullable<typeof x> => !!x);

  return { viewBox, items, edges: lines };
}

/** Generates a cached rich preview geometry directly from a template's layout. */
export function templatePreview(template: WhiteboardTemplate): TemplatePreview {
  const hit = previewCache.get(template.id);
  if (hit) return hit;
  const { nodes, edges } = template.build(previewIds());
  const out = boardPreview(nodes, edges);
  previewCache.set(template.id, out);
  return out;
}

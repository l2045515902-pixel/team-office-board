import { createReadStream } from 'node:fs';
import { readFile, readdir, stat } from 'node:fs/promises';
import { homedir } from 'node:os';
import { basename, join, resolve } from 'node:path';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';

const workspace = fileURLToPath(new URL('.', import.meta.url));
const sessions = join(process.env.CODEX_HOME || join(homedir(), '.codex'), 'sessions');
const projects = ['.', '../douyin-only-you-can-see', '../douyin-tomorrow-never-starts'];
const projectTitles = {
  'douyin-tomorrow-never-starts': '成片《为什么「明天开始」永远不会到》',
};
const seeds = {
  '01a2359d-c95f-7b71-b18f-65043b71c1f7': ['成片《只有你看得见》', 'export/only-you-can-see.mp4'],
  '01a235a3-e450-7dd0-bb4b-2ce9a6d20bba': ['3D 看板制作', 'RESULT.md'],
  '01a235b5-1804-7a61-aca4-939f80dc3de2': ['看板发布', 'RESULT-PUBLISH.md'],
  '01a235b8-a5fa-7fe2-9e9f-c0b025e64215': ['看板自动状态', 'RESULT-AUTO-STATUS.md'],
};
const cache = new Map();
const allowedStates = ['active', 'done', 'waiting', 'idle'];
const statuses = new Map([
  ['task_started', 'active'], ['task_complete', 'done'], ['turn_aborted', 'waiting'],
]);

async function inspect(file, watched) {
  const info = await stat(file);
  if (info.size === 0) return;
  const cached = cache.get(file);
  if (cached?.mtime === info.mtimeMs && cached.size === info.size) return cached.task;
  let meta;
  let task;
  const stream = createReadStream(file, { encoding: 'utf8', end: info.size - 1 });
  const lines = createInterface({ input: stream, crlfDelay: Infinity });
  try {
    for await (const line of lines) {
      let record;
      try { record = JSON.parse(line); } catch { continue; }
      if (!meta) {
        if (record.type !== 'session_meta' || typeof record.payload?.cwd !== 'string') break;
        meta = record.payload;
        if (!watched.includes(resolve(meta.cwd).toLowerCase()) || meta.source?.subagent) break;
      }
      const status = record.type === 'event_msg' && statuses.get(record.payload?.type);
      if (status) {
        const project = basename(meta.cwd);
        const [title, result] = seeds[meta.id] ?? [projectTitles[project] ?? `Codex · ${project}`];
        task = { status, title, sessionId: meta.id, updatedAt: record.timestamp };
        if (result && status !== 'active') {
          const output = await stat(join(meta.cwd, result)).catch(() => null);
          if (output?.isFile()) task.result = `${basename(meta.cwd)}/${result}`;
        }
      }
    }
  } finally {
    stream.destroy();
  }
  cache.set(file, { mtime: info.mtimeMs, size: info.size, task });
  return task;
}

let tasks = [];
let monitorError = false;
async function scan() {
  try {
    const watched = projects.map(project => resolve(workspace, project).toLowerCase());
    const files = (await readdir(sessions, { recursive: true }))
      .filter(file => basename(file).startsWith('rollout-') && basename(file).slice(8, 18) >= '2026-12-02' && file.endsWith('.jsonl'));
    const found = [];
    for (const file of files) {
      try {
        const task = await inspect(join(sessions, file), watched);
        if (task) found.push(task);
      } catch (error) {
        if (error.code !== 'ENOENT') throw error;
      }
    }
    tasks = found.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
    monitorError = false;
  } catch (error) {
    monitorError = true;
    console.error('Codex status scan:', error.message);
  } finally {
    setTimeout(scan, 2500).unref();
  }
}

const ready = scan();
let reports = {};
export async function dashboard({ base, agentReports } = {}) {
  base ??= await readFile(join(workspace, 'data/status.json'), 'utf8')
    .then(text => JSON.parse(text.replace(/^\uFEFF/, '')));
  await ready;
  try {
    reports = agentReports ?? await readFile(join(workspace, 'data/agent-status.json'), 'utf8')
      .then(text => JSON.parse(text.replace(/^\uFEFF/, '')));
  } catch (error) {
    console.error('Agent status reports:', error.message);
  }
  for (const member of base.members) {
    if (member.name === 'codex') {
      const latest = tasks.find(task => task.status === 'active') ?? tasks[0];
      Object.assign(member, {
        source: monitorError ? '自动监测（暂不可用）' : '自动监测',
        status: monitorError ? 'waiting' : latest?.status ?? 'idle',
        task: latest?.title ?? '等待任务',
        progress: monitorError ? '暂时无法读取 Codex 会话日志。' : '根据本机会话日志更新。',
        updatedAt: latest?.updatedAt,
        tasks: [latest, ...tasks.filter(task => task !== latest)].filter(Boolean).slice(0, 10),
      });
    } else {
      const report = reports?.[member.name];
      if (allowedStates.includes(report?.status) && Number.isFinite(Date.parse(report.updatedAt))) {
        member.task = '';
        member.progress = '';
        for (const field of ['task', 'progress', 'sessionId', 'result']) {
          if (typeof report[field] === 'string') member[field] = report[field].slice(0, 500);
        }
        Object.assign(member, {
          status: report.status, updatedAt: report.updatedAt,
          source: report.initial === true ? '初始记录' : '成员上报',
        });
      } else {
        member.source = '初始记录';
      }
    }
  }
  const codexStep = base.handoff.find(step => step.name === 'codex');
  if (tasks.some(task => task.sessionId === '01a2359d-c95f-7b71-b18f-65043b71c1f7' && task.status === 'done')) {
    Object.assign(codexStep, { status: 'done', label: '成片已完成' });
  }
  return base;
}

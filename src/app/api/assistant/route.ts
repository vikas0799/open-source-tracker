import { z } from 'zod';
import { answerReport, shortcut } from '@/server/assistant';
import { interpret } from '@/server/groq';
import { readBody, route } from '@/server/http';

const Question = z.strictObject({
  question: z.string().trim().min(1).max(500),
  previous: z.string().trim().max(500).nullish(),
  student_id: z.int().positive().max(2_147_483_647).nullish(),
});

export const POST = route(async request => {
  const { question, previous, student_id: studentId } = await readBody(request, Question);
  let source = 'CampusMerge';
  let plan = shortcut(question);
  if (!plan) {
    plan = await interpret(question, previous, Boolean(studentId));
    source = 'custom';
  }
  if (plan.report === 'help' && plan.guidance.trim()) {
    return { answer: plan.guidance.slice(0, 900), rows: [], source };
  }
  if (plan.report === 'help' || plan.report === 'unsupported') {
    return {
      answer: 'Try asking about PR counts, trends, rankings, repositories or sync times. For comparisons, try Alex vs Sam.',
      rows: [], source,
    };
  }
  return { ...await answerReport(plan, studentId ?? undefined), source };
}, { readsOnly: true });

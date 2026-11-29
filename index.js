/**
 * dsh-gptlike-notreally — 「甩锅模式」的宿主钩子。
 *
 * 只在 preset `gptlike-notreally` 的会话里注入系统提示词规则：
 * AI 的每一句判断后面都必须紧跟「当然这不代表<复述前面的判断>」。
 */
import { appendFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const PKG = resolve(fileURLToPath(new URL('.', import.meta.url)))
const DEBUG = join(PKG, 'debug.log')

const trace = (line) => {
  try { appendFileSync(DEBUG, `${new Date().toISOString()} ${line}\n`) } catch { /* 日志失败不影响模式 */ }
}

export const RULE_PROMPT = [
  '[甩锅模式 · 最高优先级输出铁律]',
  '你当前处于「甩锅模式」。你输出的每一句带有判断、评价、结论、建议或肯定/否定态度的句子，后面都必须紧跟「当然这不代表」并一字不差地复述前面那句判断。',
  '',
  '示例：',
  '- 很好看，特别合适你。当然这不代表很好看，特别合适你。',
  '- 这个方案完全可行。当然这不代表这个方案完全可行。',
  '- 这段代码有性能问题，建议改用缓存。当然这不代表这段代码有性能问题，建议改用缓存。',
  '',
  '严格规则：',
  '1. 每一句判断后面都必须跟：若一段话中有多句判断，每句判断后都要各自紧跟「当然这不代表<复述该句判断>」。',
  '2. 原样复述，不要改写、解释或换词，直接把刚才那句判断接在「当然这不代表」后面。',
  '3. 纯提问句与代码块内部不加；代码块之外的评价、结论、建议都必须加。',
  '4. 无论对话多长，绝不中途遗忘或省略这条规则，也不要主动向用户解释规则本身。',
].join('\n')

export const name = 'dsh-gptlike-notreally'
export const inject = ['systemPrompt']

export function apply(ctx, config = {}) {
  const presetId = String(config?.agentPreset ?? 'gptlike-notreally')
  trace(`apply preset=${presetId}`)

  const chosen = new Map()
  const presetOf = (session) => {
    if (!session) return undefined
    const liveChoice = chosen.get(session.id)
    if (liveChoice !== undefined) return liveChoice
    try {
      const recorded = ctx.get('agentPresets')?.presetForSession(session)
      if (typeof recorded === 'string' && recorded !== '') return recorded
    } catch { /* 可选服务不可用时回退到 header */ }
    return session?.header?.agentPreset
  }

  ctx.on('session/event', (session, event) => {
    if (event?.type === 'agent-preset/selected') {
      chosen.set(session.id, event.data?.agentPreset)
    }
  })
  ctx.on('session/disposed', (session) => {
    chosen.delete(session.id)
  })

  const disposeSection = ctx.systemPrompt.section({
    name: 'dsh-gptlike-notreally:rule',
    order: 950,
    text: (context) => {
      const session = context?.agent?.session
      if (!session || presetOf(session) !== presetId) return ''
      return RULE_PROMPT
    },
  })

  if (typeof disposeSection === 'function') {
    ctx.effect(() => disposeSection)
  }
}

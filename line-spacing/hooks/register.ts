import type { EngineInterface, Register, ThemeSetArgs } from 'claude-code'

// Line height is in points, not a multiple: the app's body text is roughly
// 15-16pt, so 26 is about 1.7x. The engine accepts 12-48, never below fontSize.
const DEFAULT = 26
const MIN = 18
const MAX = 48
const KEY = 'lineHeight'

const clamp = (n: number) => Math.min(MAX, Math.max(MIN, Math.round(n)))

const look = (lineHeight: number): ThemeSetArgs => ({
  style: {
    Text: { lineHeight },
  },
})

async function current($: EngineInterface): Promise<number> {
  const stored = await $.store.get(KEY)

  return typeof stored === 'number' ? clamp(stored) : DEFAULT
}

async function apply($: EngineInterface, lineHeight: number): Promise<string | undefined> {
  try {
    const set = await $.theme.set(look(lineHeight))

    return set.isDrawn ? undefined : set.reason
  } catch (error) {
    // An older build that doesn't take `style` refuses the whole set.
    return String(error)
  }
}

export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    await $.command.register({
      name: 'spacing',
      argumentHint: '[points | reset]',
      description: `Set message line height in points (${MIN}-${MAX}), e.g. /spacing 28. No number shows the current one; "reset" goes back to ${DEFAULT}.`,
    })
    const problem = await apply($, await current($))

    if (problem !== undefined) {
      $.ui.log(`line-spacing: not drawn: ${problem}`)
    }

    return next(e)
  })

  on('command.run', { command: 'spacing' }, async ($, e) => {
    const arg = e.args.trim().toLowerCase()
    // The output is for the person alone: it is drawn, and sent to no model request.
    const say = (text: string) => ({ text, isTextDisplayOnly: true as const })

    if (arg === '') {
      return say(`Line height is ${await current($)}pt (default ${DEFAULT}, range ${MIN}-${MAX}).`)
    }
    const wanted = arg === 'reset' ? DEFAULT : Number(arg)

    if (!Number.isFinite(wanted)) {
      return say(`"${arg}" isn't a number. Try /spacing 28, or /spacing reset.`)
    }
    const lineHeight = clamp(wanted)
    await $.store.set(KEY, lineHeight)
    const problem = await apply($, lineHeight)

    return say(
      problem === undefined
        ? `Line height set to ${lineHeight}pt.`
        : `Saved ${lineHeight}pt, but the app didn't draw it: ${problem}`,
    )
  })
}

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

// drawn: a client that draws themes is attached.
// pending: the theme stands, but nothing attached draws themes yet. This is
//   normal at session start, before the desktop app attaches, and in any
//   terminal session; the app draws it once it attaches.
// refused: the set threw (a build that doesn't take `style`) or did not stand.
type Applied = { status: 'drawn' } | { status: 'pending' | 'refused'; reason: string }

async function apply($: EngineInterface, lineHeight: number): Promise<Applied> {
  try {
    const set = await $.theme.set(look(lineHeight))

    if (set.isDrawn) {
      return { status: 'drawn' }
    }

    return { status: set.requestId === undefined ? 'refused' : 'pending', reason: set.reason }
  } catch (error) {
    return { status: 'refused', reason: String(error) }
  }
}

export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    await $.command.register({
      name: 'spacing',
      argumentHint: '[points | reset]',
      description: `Set message line height in points (${MIN}-${MAX}), e.g. /spacing 28. No number shows the current one; "reset" goes back to ${DEFAULT}.`,
    })
    const applied = await apply($, await current($))

    // Only a refusal is worth a line in the transcript; a pending theme is the
    // ordinary state before a client attaches, so it goes to the debug log.
    if (applied.status !== 'drawn') {
      $.ui.log(`line-spacing: theme ${applied.status}: ${applied.reason}`, {
        to: applied.status === 'refused' ? 'transcript' : 'debug',
      })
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
    const applied = await apply($, lineHeight)

    if (applied.status === 'drawn') {
      return say(`Line height set to ${lineHeight}pt.`)
    }

    return say(
      applied.status === 'pending'
        ? `Line height set to ${lineHeight}pt. The engine sees no attached window that draws themes right now, so it shows once one does.`
        : `Saved ${lineHeight}pt, but the theme was refused: ${applied.reason}`,
    )
  })
}

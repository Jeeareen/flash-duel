import { useEffect, useRef, useState } from 'react'
import type { ReactNode } from 'react'

type IconName = 'bolt' | 'trophy' | 'left' | 'right' | 'external' | 'copy' | 'sound' | 'mute' | 'wallet' | 'ledger' | 'target' | 'flag' | 'check'

const paths: Record<IconName, ReactNode> = {
  bolt: <path d="m13 2-9 12h7l-1 8 10-12h-7l1-8Z" />,
  trophy: <><path d="M8 3h8v7a4 4 0 0 1-8 0V3ZM8 5H4v2a4 4 0 0 0 4 4m8-6h4v2a4 4 0 0 1-4 4m-4 3v6m-4 1h8" /></>,
  left: <path d="m11 5-7 7 7 7M4 12h16" />,
  right: <path d="m13 5 7 7-7 7m7-7H4" />,
  external: <path d="M7 17 17 7M7 7h10v10" />,
  copy: <><rect x="8" y="8" width="12" height="12" rx="2" /><path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2" /></>,
  sound: <path d="M3 9h4l5-4v14l-5-4H3Zm13-1a6 6 0 0 1 0 8m3-11a10 10 0 0 1 0 14" />,
  mute: <path d="M3 9h4l5-4v14l-5-4H3Zm13 0 5 6m0-6-5 6" />,
  wallet: <><path d="M20 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-2M4 7h14" /><path d="M16 9h5v6h-5a3 3 0 0 1 0-6Z" /></>,
  ledger: <><rect x="5" y="3" width="15" height="18" rx="1" /><path d="M8 3v18m3-13h6m-6 4h6m-6 4h4m-7-9H3m5 5H3m5 5H3" /></>,
  target: <><circle cx="12" cy="12" r="7" /><circle cx="12" cy="12" r="2" /><path d="M12 2v3m0 14v3M2 12h3m14 0h3" /></>,
  flag: <path d="M5 21V4m0 1c6-4 8 4 15 0v10c-7 4-9-4-15 0" />,
  check: <path d="m5 12 4 4L19 6" />,
}

function Icon({ name, size = 17 }: { name: IconName; size?: number }) {
  return <svg aria-hidden="true" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round" className="shrink-0">{paths[name]}</svg>
}

function Emblem() {
  return <svg aria-hidden="true" viewBox="0 0 52 54" className="h-[54px] w-[52px] shrink-0 text-gold" fill="none">
    <path d="M26 2 49 11v23L26 52 3 34V11Z" fill="#392418" stroke="currentColor" />
    <path d="M26 6 45 14v18L26 47 7 32V14Z" stroke="#a47542" />
    <path d="m14 23 5-3 2-8 5 3 5-3 2 8 5 3c-4 5-17 6-24 0Z" fill="currentColor" />
    <path d="m20 20 6 2 6-2" stroke="#51321f" />
    <path d="m27 25-7 9h6l-1 8 8-11h-6l1-6Z" fill="currentColor" stroke="#392418" />
  </svg>
}

const mutedButton = 'inline-flex min-h-11 items-center justify-center gap-2 rounded-md px-3 text-sm font-semibold text-dust hover:bg-[#ffffff0d] hover:text-cream'
const primaryButton = 'gold-button inline-flex min-h-11 items-center justify-center gap-2 rounded-md px-5 py-2.5 text-sm font-bold'
const green = 'inline-flex items-center gap-1.5 font-mono text-sm text-emerald-ink'
const panel = 'rounded-xl border border-line bg-surface'
const eyebrow = 'text-sm font-semibold tracking-[.16em] uppercase'
const block = '89469899'
const blockLink = (number: string) => `https://testnet.monadvision.com/block/${number}`
const sampleReceipts = [
  { id: 'shot', icon: 'target', label: 'Shoot', detail: 'VALID SHOT at block #89469233', latency: 767, hash: '0x031ef0bc…', href: blockLink('89469233') },
  { id: 'start', icon: 'flag', label: 'Start Round', detail: '(block #89469205)', latency: 767, hash: '0x9a72c814…', href: blockLink('89469205') },
] satisfies Receipt[]

type Receipt = { id: string; icon: IconName; label: string; detail: string; latency?: number; hash?: string; href?: string }
type Phase = 'victory' | 'lobby' | 'ready' | 'waiting' | 'draw' | 'round' | 'lost'
type Duel = { id: number; score?: [number, number]; practice?: boolean; speed?: number; receipts?: Receipt[] }

const sampleDuels: Duel[] = [
  { id: 6 },
  { id: 5, score: [2, 1], speed: 767, receipts: sampleReceipts },
  { id: 4, score: [0, 2] },
  { id: 3, score: [0, 2] },
  { id: 2, score: [2, 1] },
  { id: 1, score: [2, 0] },
]

function Player({ opponent = false, wins, speed, status }: { opponent?: boolean; wins: number; speed?: number; status?: string }) {
  return <section aria-label={opponent ? 'Opponent' : 'You'} className={`min-w-0 ${opponent ? 'text-right' : ''}`}>
    <div className={`flex flex-wrap items-center gap-x-3 gap-y-1 ${opponent ? 'justify-end' : ''}`}>
      <h3 className="font-bold">{opponent ? 'Opponent' : 'You'}</h3>
      <span className="text-sm text-dust">{opponent ? '10' : '70'} · Bronze</span>
    </div>
    <p className="mt-0.5 font-mono text-sm text-dust">{opponent ? '0xfD5f...62db' : '0xB60c...b2b4'}</p>
    <div className={`mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 ${opponent ? 'flex-row-reverse' : ''}`}>
      <div role="img" className="flex gap-1.5" aria-label={`${wins} round wins`}>{[0, 1].map(i => <span key={i} className={`h-2.5 w-2.5 rounded-full border ${i < wins ? 'border-gold bg-gold' : 'border-[#998169]'}`} />)}</div>
      {speed != null ? <span className={green}>{speed} ms</span> : status && <span className="text-sm text-dust">{status}</span>}
    </div>
  </section>
}

function LobbyBoard({ duels, onResult }: { duels: Duel[]; onResult: (duel: Duel) => void }) {
  return <div className="mt-6 grid items-start gap-5 lg:grid-cols-[1.75fr_1fr]">
    <section className={panel} aria-labelledby="recent-duels">
      <div className="flex items-center justify-between gap-3 px-5 py-4">
        <h2 id="recent-duels" className="text-xl font-bold">Recent duels</h2>
        <span className="text-sm text-dust">{duels.length} matches</span>
      </div>
      <div aria-hidden="true" className="hidden grid-cols-[minmax(0,1.1fr)_minmax(0,.95fr)_minmax(0,.75fr)_100px] gap-3 border-y border-line bg-[#ffffff03] px-5 py-2.5 text-sm text-dust sm:grid"><span>Duel</span><span>Result</span><span>Pot</span><span /></div>
      <ul className="divide-y divide-line border-t border-line sm:border-t-0">
        {duels.map(duel => <li key={duel.id} className="grid min-h-12 grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 px-5 py-2 text-sm sm:grid-cols-[minmax(0,1.1fr)_minmax(0,.95fr)_minmax(0,.75fr)_100px] sm:py-1">
          <span className="font-semibold">{duel.practice ? `Practice #${duel.id - 6}` : `Duel #${duel.id}`}</span>
          <span className="col-start-1 row-start-2 inline-flex items-center gap-2 text-dust sm:col-auto sm:row-auto"><span aria-hidden="true" className={`h-1.5 w-1.5 rounded-full ${!duel.score ? 'bg-[#948476]' : duel.score[0] === 2 ? 'bg-emerald-ink' : 'bg-gold'}`} />{duel.score ? `${duel.score[0] === 2 ? 'Won' : 'Lost'} · ${duel.score.join('–')}` : 'Cancelled'}</span>
          <span className="hidden font-mono text-dust sm:block">{duel.practice ? '—' : '0.20 MON'}</span>
          {duel.score && <button type="button" aria-label={`View result for ${duel.practice ? `practice ${duel.id - 6}` : `duel ${duel.id}`}`} className="col-start-2 row-span-2 row-start-1 inline-flex min-h-11 items-center justify-end gap-1.5 whitespace-nowrap text-sm font-semibold text-gold hover:text-cream sm:col-auto sm:row-auto" onClick={() => onResult(duel)}>View result <Icon name="right" size={14} /></button>}
        </li>)}
      </ul>
    </section>
    <section className={panel} id="leaderboard" aria-labelledby="leaderboard-title">
      <div className="flex items-center gap-3 px-5 pt-4"><Icon name="trophy" size={20} /><h2 id="leaderboard-title" className="text-xl font-bold">Most wanted</h2></div>
      <p className="px-5 pt-1 pb-4 text-sm text-dust">Leaderboard · Monad testnet demo</p>
      <table className="w-full text-left text-sm">
        <thead className="border-y border-line text-dust"><tr><th scope="col" className="py-2.5 pl-5 font-medium">#</th><th scope="col" className="px-2 font-medium">Gunslinger</th><th scope="col" className="pr-5 text-right font-medium">Trophies</th></tr></thead>
        <tbody>{['0xB60c...b2b4', '0xfD5f...62db'].map((key, i) => <tr key={key} className={i === 0 ? 'border-b border-line bg-[#e7b9770b]' : ''}>
          <td className="py-3 pl-5 text-dust">{i + 1}</td><td className="px-2"><span className="block font-mono">{key}</span><span className="text-dust">{i === 0 ? 'You · Bronze' : 'Bronze'}</span></td><td className="pr-5 text-right font-mono font-semibold text-gold">{i === 0 ? 70 : 10}</td>
        </tr>)}</tbody>
      </table>
    </section>
  </div>
}

export default function App() {
  const [phase, setPhase] = useState<Phase>('lobby')
  const [duels, setDuels] = useState<Duel[]>(sampleDuels)
  const [duelId, setDuelId] = useState(5)
  const [howTo, setHowTo] = useState(false)
  const [preview, setPreview] = useState(true)
  const [wins, setWins] = useState<[number, number]>([2, 1])
  const [round, setRound] = useState(3)
  const [speed, setSpeed] = useState<number | undefined>(767)
  const [receipts, setReceipts] = useState<Receipt[]>(sampleReceipts)
  const [roundNote, setRoundNote] = useState('')
  const [balance, setBalance] = useState(0.1972)
  const [connected, setConnected] = useState(true)
  const [sound, setSound] = useState(true)
  const [notice, setNotice] = useState('')
  const [imageFailed, setImageFailed] = useState(false)
  const drawAt = useRef(0)
  const audio = useRef<AudioContext | null>(null)
  const pageTitle = useRef<HTMLHeadingElement>(null)
  const inLobby = phase === 'lobby'
  const navigated = useRef(false)

  useEffect(() => {
    if (!navigated.current) return
    pageTitle.current?.focus({ preventScroll: true })
    window.scrollTo(0, 0)
  }, [inLobby])

  function goToLobby() {
    navigated.current = true
    setPhase('lobby')
  }

  function viewResult(duel: Duel) {
    if (!duel.score) return
    navigated.current = true
    setDuelId(duel.id)
    setPreview(!duel.practice)
    setWins(duel.score)
    setRound(duel.score[0] + duel.score[1])
    setSpeed(duel.speed)
    setReceipts(duel.receipts ?? [])
    setRoundNote('The opponent won this match.')
    setPhase(duel.score[0] === 2 ? 'victory' : 'lost')
  }

  function cue(frequency: number) {
    if (!sound) return
    try {
      const ctx = audio.current ?? new AudioContext()
      audio.current = ctx
      void ctx.resume().catch(() => {})
      const tone = ctx.createOscillator()
      const gain = ctx.createGain()
      tone.frequency.value = frequency
      gain.gain.setValueAtTime(0.085, ctx.currentTime)
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.21)
      tone.connect(gain).connect(ctx.destination)
      tone.start()
      tone.stop(ctx.currentTime + 0.22)
    } catch { /* The visual signal remains available. */ }
  }

  function finish(elapsed?: number) {
    const won = elapsed != null && elapsed <= 950
    const next: [number, number] = [wins[0] + Number(won), wins[1] + Number(!won)]
    setWins(next)
    setSpeed(elapsed)
    setRoundNote(elapsed == null ? 'False start. Wait for the draw signal.' : won ? `You fired first in ${elapsed} ms.` : `The opponent fired first. Your time: ${elapsed} ms.`)
    const receipt: Receipt = { id: `shot-${round}`, icon: 'target', label: 'Shoot', detail: elapsed == null ? 'FALSE START · Practice' : `${won ? 'VALID SHOT' : 'OUTDRAWN'} · Practice`, latency: elapsed }
    const nextReceipts = [receipt, ...receipts]
    setReceipts(nextReceipts)
    if (next[0] === 2 || next[1] === 2) {
      setDuels(prev => [{ id: duelId, score: next, practice: true, speed: elapsed, receipts: nextReceipts }, ...prev])
    }
    setPhase(next[0] === 2 ? 'victory' : next[1] === 2 ? 'lost' : 'round')
    cue(won ? 660 : 190)
  }

  function act() {
    if (phase === 'victory' || phase === 'lost') goToLobby()
    else if (phase === 'lobby') {
      navigated.current = true
      setDuelId(Math.max(...duels.map(duel => duel.id)) + 1)
      setPreview(false)
      setWins([0, 0])
      setRound(1)
      setSpeed(undefined)
      setReceipts([])
      setPhase('ready')
    } else if (phase === 'ready') {
      cue(260)
      const receipt: Receipt = { id: `start-${round}`, icon: 'flag', label: 'Start Round', detail: `Round ${round} · Practice` }
      setReceipts(prev => [receipt, ...prev])
      setPhase('waiting')
    } else if (phase === 'waiting') finish()
    else if (phase === 'draw') finish(Math.max(1, Math.round(performance.now() - drawAt.current)))
    else if (phase === 'round') {
      setRound(n => n + 1)
      setSpeed(undefined)
      setPhase('ready')
    }
  }

  useEffect(() => {
    if (phase !== 'waiting') return
    const timer = window.setTimeout(() => {
      drawAt.current = performance.now()
      setPhase('draw')
      cue(880)
    }, 1150 + Math.random() * 2150)
    return () => window.clearTimeout(timer)
  }, [phase, sound])

  useEffect(() => {
    const handler = (event: KeyboardEvent) => {
      if (event.code !== 'Space' || event.repeat || !['ready', 'waiting', 'draw', 'round'].includes(phase)) return
      if (event.target instanceof Element && event.target.closest('a, button:not([data-duel-action]), input, summary')) return
      event.preventDefault()
      act()
    }
    window.addEventListener('keydown', handler)
    return () => window.removeEventListener('keydown', handler)
  })

  useEffect(() => {
    if (!notice) return
    const timer = window.setTimeout(() => setNotice(''), 3000)
    return () => window.clearTimeout(timer)
  }, [notice])

  const won = phase === 'victory'
  const completed = won || phase === 'lost'
  const heading: Record<Phase, string> = { victory: 'Duel won', lobby: 'The Duel Lobby', ready: 'Take your mark', waiting: 'Hold steady…', draw: 'Draw!', round: 'Round complete', lost: 'Duel lost' }
  const subtitle: Record<Phase, string> = { victory: preview ? '0.20 MON won · +30 trophies' : 'You won the practice duel.', lobby: '', ready: 'Wait for the draw signal before firing.', waiting: 'Fire early and you lose the round.', draw: 'Press Space or click to fire.', round: roundNote, lost: roundNote }
  const action: Record<Phase, string> = { victory: 'Back to lobby', lobby: 'Start practice duel', ready: 'Ready up', waiting: 'Wait for draw', draw: 'Draw [Space]', round: 'Next round', lost: 'Back to lobby' }

  return <div className="min-h-screen">
    <header className="relative z-10 border-b border-line bg-[#13110f]">
      <div className="mx-auto flex max-w-[1352px] flex-wrap items-center justify-between gap-x-6 gap-y-1 px-4 py-2 sm:px-8">
        <button type="button" aria-label="Flash Duel main menu" className="flex min-h-12 items-center gap-2.5 rounded-md text-cream hover:text-gold [&_svg]:h-9 [&_svg]:w-9" onClick={goToLobby}>
          <Emblem /><span className="font-west text-lg leading-none tracking-wide sm:text-xl">FLASH DUEL</span>
        </button>
        <div className="flex flex-wrap items-center gap-1 sm:gap-3">
          <span className="inline-flex items-center gap-2 pr-2 text-sm font-semibold text-lilac"><span aria-hidden="true" className="h-2 w-2 rotate-45 rounded-[2px] bg-[#a08cfb]" /> Monad<span className="hidden sm:inline"> Testnet</span></span>
          <details className="sm:relative" onKeyDown={event => {
            if (event.key !== 'Escape' || !event.currentTarget.open) return
            event.currentTarget.open = false
            event.currentTarget.querySelector('summary')?.focus()
          }}>
            <summary className={`${mutedButton} cursor-pointer list-none border border-line [&::-webkit-details-marker]:hidden`}><Icon name="wallet" size={16} /><span>{connected ? 'Game Key' : 'Connect demo'}</span><span aria-hidden="true" className="ml-0.5 h-1.5 w-1.5 rotate-45 border-r border-b border-current" /></summary>
            <div className={`${panel} absolute end-4 top-full z-20 mt-2 w-64 max-w-[calc(100vw-2rem)] p-3 shadow-xl sm:end-0`}>
              <p className="px-2 pt-1 pb-2 text-sm text-dust">Demo wallet · no live transactions</p>
              {connected && <>
                <p className="px-2 font-mono text-sm text-cream">{balance.toFixed(4)} MON</p>
                <button type="button" className={`${mutedButton} mt-1 w-full justify-start`} aria-label="Copy displayed demo game key" onClick={async () => {
                  try { await navigator.clipboard.writeText('0xB60c...b2b4'); setNotice('Displayed demo Game Key copied.') } catch { setNotice('Clipboard unavailable. Game Key: 0xB60c...b2b4') }
                }}><span className="font-mono">0xB60c...b2b4</span><Icon name="copy" size={14} /></button>
                <button type="button" className={`${mutedButton} w-full justify-start text-gold`} onClick={() => { setBalance(x => x + 0.25); setNotice('Added 0.25 demo MON. No transaction was sent.') }}>+0.25 demo MON</button>
              </>}
              <button type="button" className={`${mutedButton} w-full justify-start`} onClick={() => { setConnected(!connected); setNotice(connected ? 'Demo wallet disconnected.' : 'Demo wallet connected.') }}>{connected ? 'Disconnect' : 'Connect demo wallet'}</button>
            </div>
          </details>
          <button type="button" className={`${mutedButton} w-11 px-0`} aria-label="Sound" aria-pressed={sound} onClick={() => setSound(!sound)}><Icon name={sound ? 'sound' : 'mute'} size={18} /></button>
        </div>
      </div>
    </header>

    <main className="mx-auto max-w-[1352px] px-4 pt-5 sm:px-8 sm:pt-7">
      {inLobby ? <>
        <section aria-labelledby="lobby-title" className={`${panel} relative isolate flex min-h-[354px] items-center overflow-hidden bg-[#211811]`}>
          {!imageFailed && <img src="/duel-arena.webp" alt="" onError={() => setImageFailed(true)} className="absolute inset-y-0 right-0 -z-20 h-full w-full object-cover object-[center_46%] sm:w-[82%]" />}
          {imageFailed && <p className="absolute right-4 bottom-3 text-sm text-dust">Arena illustration unavailable</p>}
          <div aria-hidden="true" className="absolute inset-0 -z-10 bg-[linear-gradient(90deg,#191410_0%,#191410f5_21%,#191410ad_55%,#19141040_100%)] sm:bg-[linear-gradient(90deg,#191410_0%,#191410_19%,#191410ed_32%,#19141055_63%,#19141012_100%)]" />
          <div className="p-6 sm:p-10 lg:p-12">
            <p className={`${eyebrow} mb-4 flex items-center gap-2.5 text-gold`}><Icon name="target" size={17} /> The Saloon</p>
            <h1 ref={pageTitle} tabIndex={-1} id="lobby-title" className="font-west text-[clamp(2.1rem,5vw,4.35rem)] leading-[1.1] text-cream outline-none">The Duel Lobby</h1>
            <p className="mt-4 max-w-[340px] text-base leading-relaxed text-dust">One opponent. Three rounds at most. Wait for the signal, then be the first to draw.</p>
            <div className="mt-7 flex flex-wrap items-center gap-2 sm:gap-4">
              <button type="button" className={primaryButton} onClick={act}><Icon name="bolt" size={17} />{action.lobby}</button>
              <button type="button" className={`${mutedButton} text-cream`} aria-expanded={howTo} aria-controls="how-to-play" onClick={() => setHowTo(!howTo)}>How to play <span aria-hidden="true" className={`ml-0.5 h-1.5 w-1.5 border-r border-b border-current ${howTo ? 'rotate-[225deg]' : 'rotate-45'}`} /></button>
            </div>
          </div>
        </section>
        <div id="how-to-play" hidden={!howTo} className={`${panel} mt-4 p-5`}>
          <h2 className="text-lg font-bold">How to play</h2>
          <ol className="mt-3 grid list-inside list-decimal gap-3 text-sm text-dust sm:grid-cols-3">
            <li>Ready up and wait for <strong className="text-cream">Draw!</strong></li>
            <li>Press <strong className="text-cream">Space</strong> or click to fire. An early shot loses the round.</li>
            <li>Win <strong className="text-cream">two rounds</strong> to take the match. Practice has no stakes.</li>
          </ol>
        </div>
        <LobbyBoard duels={duels} onResult={viewResult} />
      </> : <>
        <div className="mb-3 flex flex-wrap items-center justify-between gap-x-5 gap-y-1">
          <button type="button" className={`${mutedButton} -ml-2 px-2`} onClick={goToLobby}><Icon name="left" size={16} /> Lobby</button>
          <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
            <h1 ref={pageTitle} tabIndex={-1} className="text-lg font-bold outline-none">{preview ? `Duel #${duelId}` : `Practice #${duelId - 6}`}</h1>
            <p className="text-sm text-dust">Round {round} of 3 <span aria-hidden="true" className="px-1">·</span> {preview ? 'Pot: 0.20 MON' : 'No stakes'}</p>
          </div>
        </div>
        <section aria-label="Duel arena" className={`${panel} overflow-hidden`}>
          <div className="relative isolate grid min-h-[374px] place-items-center bg-[radial-gradient(ellipse_at_center,#704222,#231710_80%)] px-4 py-8 sm:min-h-[clamp(410px,60vh,710px)]">
            {!imageFailed && <img src="/duel-arena.webp" alt="Two gunslingers face off at sunset on a dusty Western main street." onError={() => setImageFailed(true)} className="absolute inset-0 -z-10 h-full w-full object-cover object-[center_43%]" />}
            {imageFailed && <p className="absolute top-4 right-4 text-sm text-cream">Arena illustration unavailable</p>}
            <section aria-label="Match action" className="w-full max-w-[360px] rounded-xl border border-[#7f674a] bg-[#17130ff7] px-5 py-6 text-center shadow-[0_8px_28px_#0005]">
              <div aria-live="polite">
                <p className={`${eyebrow} mb-2 text-dust`}>{completed ? 'Match complete' : `Round ${round}`}</p>
                <h2 className="font-west text-[clamp(1.45rem,3.7vw,2.125rem)] leading-tight text-gold">{heading[phase]}</h2>
                <p className="mt-2 text-sm leading-relaxed text-cream">{subtitle[phase]}</p>
              </div>
              <button type="button" data-duel-action className={`${phase === 'waiting' ? `${mutedButton} border border-line` : primaryButton} mt-4`} onClick={act}>{phase === 'draw' && <Icon name="bolt" size={17} />}{action[phase]}</button>
            </section>
          </div>
          <div className="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-2 border-t border-line px-3 py-3.5 sm:gap-6 sm:px-5">
            <Player wins={wins[0]} speed={speed} status={phase === 'lost' ? 'Defeated' : undefined} />
            <span className="font-mono text-sm font-semibold whitespace-nowrap text-gold sm:text-lg" aria-label={`Score ${wins[0]} to ${wins[1]}`}>{wins[0]}–{wins[1]}</span>
            <Player opponent wins={wins[1]} status={won ? 'Defeated' : phase === 'lost' ? 'Winner' : undefined} />
          </div>
        </section>
        <details key={`${preview}-${duelId}`} className={`${panel} group mt-4`}>
          <summary className="flex min-h-12 cursor-pointer list-none flex-wrap items-center gap-x-3 gap-y-1 rounded-xl px-4 py-1.5 text-sm font-semibold hover:bg-[#ffffff05] [&::-webkit-details-marker]:hidden">
            <Icon name="ledger" size={17} /><span>{preview ? 'On-chain duel receipts' : 'Practice log'}</span><span className="font-normal text-dust">{receipts.length} events</span><span aria-hidden="true" className="ml-auto h-2 w-2 rotate-45 border-r border-b border-dust group-open:rotate-[225deg]" />
          </summary>
          <div className="border-t border-line px-4">
            {preview && receipts.length > 0 && <p className="flex flex-wrap items-center gap-x-4 py-0.5 text-sm text-dust">Monad Testnet · Sample receipts <a className="inline-flex min-h-11 items-center gap-1 text-lilac hover:underline" href={blockLink(block)} target="_blank" rel="noreferrer" title={`Open referenced block #${block}`}>View block on MonadVision <Icon name="external" size={15} /></a></p>}
            {receipts.length ? <ul className="divide-y divide-line">{receipts.map(row => <li key={row.id} className="flex min-h-11 flex-wrap items-center justify-between gap-x-4 gap-y-1 py-1 text-sm">
              <div className="flex flex-wrap items-center gap-x-2 gap-y-1"><Icon name={row.icon} size={16} /><strong>{row.label}</strong><span className="text-dust">{row.detail}</span></div>
              <div className="flex flex-wrap items-center gap-x-4">{row.latency != null && <span className={green}>{row.latency} ms</span>}{row.href && <a href={row.href} target="_blank" rel="noreferrer" title="Open the block associated with this sample hash" className="inline-flex min-h-11 items-center gap-1 font-mono text-lilac hover:underline">{row.hash} <Icon name="external" size={15} /></a>}</div>
            </li>)}</ul> : <p className="py-3 text-sm text-dust">{preview ? 'No sample receipts are available for this duel.' : 'Round events appear here as you play.'}</p>}
          </div>
        </details>
      </>}
      <footer className="mt-6 flex flex-wrap items-center justify-between gap-x-4 gap-y-1 border-t border-line py-4 text-sm text-dust"><span>Flash Duel · Built for Monad</span><span>Demo gameplay · No live transactions</span></footer>
    </main>
    <div role="status" className={notice ? `${panel} fixed right-4 bottom-4 z-30 max-w-[calc(100%-2rem)] px-4 py-3 text-sm shadow-xl` : 'sr-only'}>{notice}</div>
  </div>
}

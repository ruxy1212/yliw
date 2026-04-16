import { useCallback, useEffect, useMemo, useRef, useState, type MouseEvent } from 'react'

const TOTAL_YEARS = 90
const TOTAL_WEEKS = TOTAL_YEARS * 52

type Quote = {
  text: string
  author: string
}

type InsightMode = 'quote' | 'advice'

type TooltipPosition = {
  x: number
  y: number
}

type TooltipState = {
  visible: boolean
  weekIndex: number
  position: TooltipPosition
}

type WeekStatus = 'lived' | 'current' | 'future'

const quotes: Quote[] = [
  { text: 'The two most important days in your life are the day you are born and the day you find out why.', author: 'Mark Twain' },
  { text: 'It is not that we have so little time but that we lose so much.', author: 'Seneca' },
  { text: 'You only live once, but if you do it right, once is enough.', author: 'Mae West' },
  { text: 'The trouble is, you think you have time.', author: 'Jack Kornfield' },
  { text: "One day you will wake up and there won't be any more time to do the things you've always wanted.", author: 'Paulo Coelho' },
  { text: 'We must be willing to let go of the life we planned so as to have the life that is waiting for us.', author: 'Joseph Campbell' },
  { text: "Your time is limited, so don't waste it living someone else's life.", author: 'Steve Jobs' },
  { text: 'The fear of death follows from the fear of life. A man who lives fully is prepared to die at any time.', author: 'Mark Twain' },
  { text: 'Life is not measured by the number of breaths we take, but by the moments that take our breath away.', author: 'Maya Angelou' },
  { text: 'Do not dwell in the past, do not dream of the future, concentrate the mind on the present moment.', author: 'Buddha' },
]

const msPerWeek = 1000 * 60 * 60 * 24 * 7
const msPerYear = 1000 * 60 * 60 * 24 * 365.25
const insightRequestTimeoutMs = 5000

const toDateInputValue = (date: Date): string => {
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')

  return `${year}-${month}-${day}`
}

const parseDateInput = (value: string): Date | null => {
  if (!value) {
    return null
  }

  const date = new Date(`${value}T00:00:00`)
  return Number.isNaN(date.getTime()) ? null : date
}

const weeksDiff = (start: Date, end: Date): number => Math.floor((end.getTime() - start.getTime()) / msPerWeek)

const getWeekDate = (dob: Date, weekIndex: number): Date => {
  const date = new Date(dob)
  date.setDate(date.getDate() + weekIndex * 7)
  return date
}

const formatDate = (date: Date): string => date.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })

const createDefaultDOB = (): Date => {
  const today = new Date()
  return new Date(today.getFullYear() - 28, today.getMonth(), today.getDate())
}

const pickRandomQuote = (): Quote => quotes[Math.floor(Math.random() * quotes.length)]

const fetchWithTimeout = async (url: string): Promise<Response> => {
  const controller = new AbortController()
  const timeoutId = window.setTimeout(() => controller.abort(), insightRequestTimeoutMs)

  try {
    return await fetch(url, {
      cache: 'no-store',
      headers: {
        Accept: 'application/json',
      },
      signal: controller.signal,
    })
  } finally {
    window.clearTimeout(timeoutId)
  }
}

const fetchRandomQuoteInsight = async (): Promise<Quote> => {
  const response = await fetchWithTimeout('https://dummyjson.com/quotes/random')

  if (!response.ok) {
    throw new Error('Quote API request failed')
  }

  const data = (await response.json()) as {
    quote?: string
    author?: string
  }

  if (!data.quote) {
    throw new Error('Invalid quote payload')
  }

  return {
    text: data.quote,
    author: data.author ?? 'Unknown',
  }
}

const fetchRandomAdviceInsight = async (): Promise<Quote> => {
  const cacheBust = Date.now()
  const response = await fetchWithTimeout(`https://api.adviceslip.com/advice?t=${cacheBust}`)

  if (!response.ok) {
    throw new Error('Advice API request failed')
  }

  const data = (await response.json()) as {
    slip?: {
      advice?: string
    }
  }

  if (!data.slip?.advice) {
    throw new Error('Invalid advice payload')
  }

  return {
    text: data.slip.advice,
    author: 'Advice Slip',
  }
}

function App() {
  const defaultDob = useMemo(() => createDefaultDOB(), [])
  const [dobInput, setDobInput] = useState<string>(() => toDateInputValue(defaultDob))
  const [submittedDob, setSubmittedDob] = useState<Date>(() => defaultDob)
  const [insightMode, setInsightMode] = useState<InsightMode>('quote')
  const [quote, setQuote] = useState<Quote>(() => pickRandomQuote())
  const [isInsightLoading, setIsInsightLoading] = useState(false)
  const [insightError, setInsightError] = useState<string | null>(null)
  const [tooltip, setTooltip] = useState<TooltipState>({
    visible: false,
    weekIndex: 0,
    position: { x: 0, y: 0 },
  })
  const [hasError, setHasError] = useState(false)
  const [copied, setCopied] = useState(false)

  const inputRef = useRef<HTMLInputElement | null>(null)
  const tooltipRef = useRef<HTMLDivElement | null>(null)
  const currentCellRef = useRef<HTMLDivElement | null>(null)
  const insightRequestIdRef = useRef(0)

  const now = new Date()
  const weeksLived = Math.max(0, weeksDiff(submittedDob, now))
  const currentWeekIndex = Math.min(weeksLived, TOTAL_WEEKS - 1)
  const weeksLeft = Math.max(0, TOTAL_WEEKS - weeksLived)
  const ageYears = Math.max(0, (now.getTime() - submittedDob.getTime()) / msPerYear)
  const pctDone = Math.min(100, (weeksLived / TOTAL_WEEKS) * 100)

  const weekStatuses = useMemo<WeekStatus[]>(() => {
    return Array.from({ length: TOTAL_WEEKS }, (_, index) => {
      if (index < weeksLived) {
        return 'lived'
      }

      if (index === currentWeekIndex) {
        return 'current'
      }

      return 'future'
    })
  }, [currentWeekIndex, weeksLived])

  const tooltipContent = useMemo(() => {
    const weekStart = getWeekDate(submittedDob, tooltip.weekIndex)
    const ageAtWeek = Math.floor((weekStart.getTime() - submittedDob.getTime()) / msPerYear)
    const title = tooltip.weekIndex === currentWeekIndex ? 'This week ✦' : `Week ${tooltip.weekIndex + 1}`

    let subtitle = ''

    if (tooltip.weekIndex < weeksLived) {
      subtitle = `Age ${ageAtWeek} · ${formatDate(weekStart)}\nA week you've already lived.`
    } else if (tooltip.weekIndex === weeksLived) {
      subtitle = `Age ${ageAtWeek} · ${formatDate(weekStart)}\nYou are here, right now.`
    } else {
      const weeksAhead = tooltip.weekIndex - weeksLived
      subtitle = `Age ${ageAtWeek} · ${formatDate(weekStart)}\n${weeksAhead.toLocaleString()} weeks from now.`
    }

    return { title, subtitle }
  }, [currentWeekIndex, submittedDob, tooltip.weekIndex, weeksLived])

  const progressLabel = `${pctDone.toFixed(1)}% of an estimated 90-year life`

  useEffect(() => {
    currentCellRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' })
  }, [currentWeekIndex])

  useEffect(() => {
    if (!copied) {
      return
    }

    const timeoutId = window.setTimeout(() => setCopied(false), 2000)
    return () => window.clearTimeout(timeoutId)
  }, [copied])

  const refreshInsight = useCallback(async (): Promise<void> => {
    const requestId = insightRequestIdRef.current + 1
    insightRequestIdRef.current = requestId

    setIsInsightLoading(true)
    setInsightError(null)

    const primaryFetcher = insightMode === 'quote' ? fetchRandomQuoteInsight : fetchRandomAdviceInsight
    const secondaryFetcher = insightMode === 'quote' ? fetchRandomAdviceInsight : fetchRandomQuoteInsight

    try {
      const primaryResult = await primaryFetcher()

      if (requestId !== insightRequestIdRef.current) {
        return
      }

      setQuote(primaryResult)
      return
    } catch {
      try {
        const secondaryResult = await secondaryFetcher()

        if (requestId !== insightRequestIdRef.current) {
          return
        }

        setQuote(secondaryResult)
        return
      } catch {
        if (requestId !== insightRequestIdRef.current) {
          return
        }

        setQuote(pickRandomQuote())
        setInsightError('Could not fetch a live insight. Showing a local quote instead.')
      }
    } finally {
      if (requestId === insightRequestIdRef.current) {
        setIsInsightLoading(false)
      }
    }
  }, [insightMode])

  useEffect(() => {
    void refreshInsight()
  }, [refreshInsight])

  const handleVisualize = (): void => {
    const parsedDob = parseDateInput(dobInput)

    if (!parsedDob) {
      setHasError(true)
      inputRef.current?.focus()
      return
    }

    setHasError(false)
    setSubmittedDob(parsedDob)
    void refreshInsight()
    setTooltip((previous) => ({
      ...previous,
      visible: false,
    }))
  }

  const handleTooltipShow = (weekIndex: number, event: MouseEvent<HTMLDivElement>): void => {
    setTooltip({
      visible: true,
      weekIndex,
      position: {
        x: event.clientX + 14,
        y: event.clientY + 14,
      },
    })
  }

  const handleTooltipMove = (event: MouseEvent<HTMLDivElement>): void => {
    setTooltip((previous) => ({
      ...previous,
      position: {
        x: event.clientX + 14,
        y: event.clientY + 14,
      },
    }))
  }

  const handleTooltipHide = (): void => {
    setTooltip((previous) => ({
      ...previous,
      visible: false,
    }))
  }

  const shareTwitter = (): void => {
    const pct = ((weeksLived / TOTAL_WEEKS) * 100).toFixed(1)
    const text = `I've lived ${weeksLived.toLocaleString()} of my ${TOTAL_WEEKS.toLocaleString()} weeks (${pct}%). How many have you used? See your life in weeks →`
    const url = `https://twitter.com/intent/tweet?text=${encodeURIComponent(text)}`
    window.open(url, '_blank', 'noopener,noreferrer')
  }

  const copyInsight = async (): Promise<void> => {
    const pct = ((weeksLived / TOTAL_WEEKS) * 100).toFixed(1)
    const message = `I've lived ${weeksLived.toLocaleString()} of my ${TOTAL_WEEKS.toLocaleString()} weeks on Earth — that's ${pct}%. Every square is one week. It puts things in perspective.`

    await navigator.clipboard.writeText(message)
    setCopied(true)
  }

  const yearTicks = Array.from({ length: TOTAL_YEARS / 10 + 1 }, (_, index) => index * 10)
  const quarterTicks = [13, 26, 39, 52]

  return (
    <>
      <h2 className="sr-only">Your Life in Weeks — an interactive visualization of your lifespan as a grid of weekly squares</h2>

      <div className="hero">
        <h1>Your life, <em>in weeks</em></h1>
        <p>Every square is one week of your life &nbsp;·&nbsp; 90 years &nbsp;·&nbsp; 4,680 weeks</p>
      </div>

      <div className="input-area">
        <span className="input-label">Born on</span>
        <input
          ref={inputRef}
          type="date"
          className={`dob-input${hasError ? ' dob-input-error' : ''}`}
          value={dobInput}
          onChange={(event) => {
            setDobInput(event.target.value)
            if (hasError) {
              setHasError(false)
            }
          }}
        />
        <select
          id="insight-mode"
          className="insight-select"
          value={insightMode}
          onChange={(event) => {
            setInsightMode(event.target.value as InsightMode)
          }}
          aria-label="Insight mode"
        >
          <option value="quote">Quotes</option>
          <option value="advice">Advice</option>
        </select>
        <button className="go-btn" onClick={handleVisualize}>Visualize →</button>
      </div>

      <div className="stats-row" style={{ display: 'flex' }}>
        <div className="stat">
          <div className="stat-num accent">{weeksLived.toLocaleString()}</div>
          <div className="stat-label">weeks lived</div>
        </div>
        <div className="stat">
          <div className="stat-num">{weeksLeft.toLocaleString()}</div>
          <div className="stat-label">weeks left (est.)</div>
        </div>
        <div className="stat">
          <div className="stat-num">{Math.floor(ageYears).toString()}</div>
          <div className="stat-label">years old</div>
        </div>
        <div className="stat">
          <div className="stat-num">{`${pctDone.toFixed(1)}%`}</div>
          <div className="stat-label">% of 90 yrs used</div>
        </div>
      </div>

      <div className="progress-bar-wrap">
        <div className="progress-bar-bg">
          <div className="progress-bar-fill" style={{ width: `${pctDone}%` }} />
        </div>
        <div className="progress-label">{progressLabel}</div>
      </div>

      <div className="grid-wrap">
        <div className="age-labels">
          {quarterTicks.map((week) => (
            <div
              key={week}
              className="age-tick show"
              style={{ gridColumnStart: week }}
            >
              {week}
            </div>
          ))}
        </div>

        {/* <div className="grid-body"> */}
          

          <div className="grid-container">
            <div className="year-labels">
              {yearTicks.map((year) => (
                <div
                  key={year}
                  className="year-tick"
                  style={{ top: `${(year / TOTAL_YEARS) * 100}%` }}
                >
                  {year}
                </div>
              ))}
            </div>
            {weekStatuses.map((status, index) => (
              <div
                key={index}
                ref={(node) => {
                  if (index === currentWeekIndex) {
                    currentCellRef.current = node
                  }
                }}
                className={`week-cell ${status}`}
                onMouseEnter={(event) => handleTooltipShow(index, event)}
                onMouseMove={handleTooltipMove}
                onMouseLeave={handleTooltipHide}
              />
            ))}
          </div>
        {/* </div> */}
      </div>

      <div className="legend">
        <div className="legend-item"><div className="legend-dot" style={{ background: 'var(--lived)' }} /> Past weeks</div>
        <div className="legend-item"><div className="legend-dot" style={{ background: 'var(--accent)' }} /> This week</div>
        <div className="legend-item"><div className="legend-dot" style={{ background: 'var(--future)' }} /> Future weeks</div>
      </div>

      <div className="quote-block">
        <div className="quote-text">“{quote.text}”</div>
        <div className="quote-author">— {quote.author}</div>
        {isInsightLoading ? <div className="quote-status">Refreshing insight…</div> : null}
        {insightError ? <div className="quote-status quote-status-error">{insightError}</div> : null}
      </div>

      <div className="share-row">
        <button className="share-btn" onClick={shareTwitter}>Share on X/Twitter</button>
        <button className="share-btn" onClick={() => void copyInsight()}>
          {copied ? 'Copied! ✓' : 'Copy insight'}
        </button>
      </div>

      <div
        ref={tooltipRef}
        className={`tooltip${tooltip.visible ? ' visible' : ''}`}
        style={{ left: `${tooltip.position.x}px`, top: `${tooltip.position.y}px` }}
      >
        <strong>{tooltipContent.title}</strong>
        <span style={{ whiteSpace: 'pre-line' }}>{tooltipContent.subtitle}</span>
      </div>
    </>
  )
}

export default App

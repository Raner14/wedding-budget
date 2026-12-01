import { useState } from 'react'
import Icon from '../Icon.jsx'
import Reveal from '../Reveal.jsx'
import { Sprig } from '../Botanicals.jsx'
import { applyScenario, calculateBudget } from '../../lib/budget.js'
import { formatMoney, formatNumber } from '../../lib/format.js'
import { MAX_MONEY, parseWhole } from '../../lib/validation.js'
import { STATUS } from './summaryView.js'
import { moneyRange } from './scenarioRange.js'
import './WhatIfPanel.css'

const RATE_MIN = 30
const RATE_MAX = 100
/** Money slider range when the entered value is 0 (nothing to anchor around). */
const EMPTY_MEAL_MAX = 1_000
const EMPTY_GIFT_MAX = 2_000
const PAGE_STEP = 10
const clamp = (v, min, max) => Math.min(max, Math.max(min, v))

const pos = (value, min, max) => (max === min ? 0 : ((clamp(value, min, max) - min) / (max - min)) * 100)

/** Track fill as a CSS gradient, from `from` (the baseline, or the start) to the value. */
function fillStyle(value, min, max, from) {
  const p = pos(value, min, max)
  const f = from === null ? 0 : pos(from, min, max)
  const [a, b] = [Math.min(f, p), Math.max(f, p)]
  const track = 'rgb(210 193 172 / .45)'
  return { '--fill': `linear-gradient(to right, ${track} ${a}%, #D9B77E ${a}%, #C98A8F ${b}%, ${track} ${b}%)` }
}

const signed = (n, text) => `${n > 0 ? '+' : '−'}${text}`

/** "+₪35 (+10%)" — the change against the entered value. */
function changeText(value, base, kind) {
  const diff = value - base
  if (diff === 0) return 'ללא שינוי'
  if (kind === 'rate') return `${signed(diff, `${Math.abs(diff)}`)} נקודות אחוז`
  const pct = base > 0 ? ` (${signed(diff, `${Math.round((Math.abs(diff) * 100) / base)}%`)})` : ''
  // Plain digits + ₪ (no Intl bidi marks): the chip is rendered left-to-right.
  return `${signed(diff, `${formatNumber(Math.abs(diff))} ₪`)}${pct}`
}

function voiceText(value, base, unitWord) {
  const diff = value - base
  const change = diff === 0 ? 'כמו בנתונים שהזנתם' : `${Math.abs(diff)} ${unitWord === 'אחוזי הגעה' ? 'נקודות אחוז' : 'שקלים'} ${diff > 0 ? 'יותר' : 'פחות'} מהנתונים שהזנתם`
  return `${value} ${unitWord}, ${change}`
}

/**
 * Whole-number field kept in sync with its slider. While typing, the raw text is kept;
 * a valid value is applied immediately, an invalid one shows an error and the scenario
 * keeps the last valid value. Leaving the field shows the applied value again.
 */
function ScenarioNumber({ id, label, value, max, unit, disabled, onChange }) {
  const [draft, setDraft] = useState(null)
  let error = null
  if (draft !== null) {
    const parsed = parseWhole(draft)
    if ('error' in parsed) error = parsed.error
    else if (parsed.value > max) error = `עד ${formatNumber(max)}`
  }

  function handleChange(text) {
    setDraft(text)
    const parsed = parseWhole(text)
    if (text.trim() !== '' && 'value' in parsed && parsed.value <= max) onChange(parsed.value)
  }

  const errorId = `${id}-error`
  return (
    <div className="scenario-number">
      <div className={`input-wrap${error ? ' is-invalid' : ''}`}>
        <input
          id={id}
          type="text"
          inputMode="numeric"
          autoComplete="off"
          dir="ltr"
          aria-label={label}
          aria-invalid={error ? 'true' : undefined}
          aria-describedby={error ? errorId : undefined}
          disabled={disabled}
          value={draft ?? (disabled ? '' : formatNumber(value))}
          onChange={(e) => handleChange(e.target.value)}
          onFocus={(e) => { setDraft(disabled ? '' : String(value)); e.target.select?.() }}
          onBlur={() => setDraft(null)}
        />
        <span className="unit" aria-hidden="true">{unit}</span>
      </div>
      {error && <p className="scenario-error" id={errorId} role="alert">{error}</p>}
    </div>
  )
}

function Slider({ id, label, numberLabel, icon, kind, value, base, min, max, maxInput, unit, fillFrom, valueText, scale, hint, disabled, onChange }) {
  function handleKeyDown(e) {
    if (e.key !== 'PageUp' && e.key !== 'PageDown') return
    e.preventDefault()
    onChange(clamp(clamp(value, min, max) + (e.key === 'PageUp' ? PAGE_STEP : -PAGE_STEP), min, max))
  }

  return (
    <div className="slider-field">
      <div className="slider-top">
        <label htmlFor={id}><Icon name={icon} />{label}</label>
        <ScenarioNumber id={`${id}-value`} label={numberLabel} value={value} max={maxInput} unit={unit} disabled={disabled} onChange={onChange} />
      </div>
      <input
        id={id}
        type="range"
        dir="ltr"
        min={min}
        max={max}
        step={1}
        value={clamp(value, min, max)}
        disabled={disabled}
        aria-valuetext={valueText}
        aria-describedby={`${id}-compare ${id}-hint`}
        style={fillStyle(value, min, max, fillFrom)}
        onChange={(e) => onChange(Number(e.target.value))}
        onKeyDown={handleKeyDown}
      />
      <div className="slider-scale" dir="ltr" aria-hidden="true">{scale.map((s, i) => <span key={i}>{s}</span>)}</div>
      <p className="slider-compare" id={`${id}-compare`} data-testid={`${id}-compare`}>
        {disabled ? '—' : (
          <>
            <span>בנתונים <bdi>{kind === 'rate' ? `${base}%` : formatMoney(base)}</bdi></span>
            <Icon name="arrowLeft" strokeWidth={2} />
            <span>בתרחיש <bdi className="strong">{kind === 'rate' ? `${value}%` : formatMoney(value)}</bdi></span>
            <span className={`slider-change${value === base ? '' : value > base ? ' is-up' : ' is-down'}`}><bdi dir="ltr">{changeText(value, base, kind)}</bdi></span>
          </>
        )}
      </p>
      <p className="slider-hint" id={`${id}-hint`}>{hint}</p>
    </div>
  )
}

/**
 * Step 3 — explore scenarios without touching the entered data.
 * Simulated values are temporary UI state (never persisted). Each one is null until the
 * user changes it, meaning "follow the entered value" — so editing the form still shows
 * through, and reset always returns to the CURRENT entered values.
 *
 * @param {{ values: object | null, disabledReason: string | null }} props
 *   `values` are the current valid budget values; null disables the panel.
 */
export default function WhatIfPanel({ values, disabledReason }) {
  const [mealOverride, setMealOverride] = useState(null)
  const [giftOverride, setGiftOverride] = useState(null)
  const [rateOverride, setRateOverride] = useState(null)

  const enabled = values !== null
  const baseMeal = values?.mealPrice ?? 0
  const baseGift = values?.averageGift ?? 0
  const baseRate = values?.attendanceRate ?? RATE_MAX
  const meal = mealOverride ?? baseMeal
  const gift = giftOverride ?? baseGift
  const rate = rateOverride ?? baseRate
  const mealRange = moneyRange(baseMeal, EMPTY_MEAL_MAX)
  const giftRange = moneyRange(baseGift, EMPTY_GIFT_MAX)
  const isNeutral = mealOverride === null && giftOverride === null && rateOverride === null

  let scenario = null
  if (enabled) {
    const scenarioValues = applyScenario(values, { mealPrice: meal, attendanceRate: rate, averageGift: gift })
    const base = calculateBudget(values)
    const result = calculateBudget(scenarioValues)
    scenario = { values: scenarioValues, result, diff: result.balance - base.balance }
  }

  function reset() {
    setMealOverride(null)
    setGiftOverride(null)
    setRateOverride(null)
  }

  const status = scenario ? STATUS[scenario.result.balanceStatus] : null
  const diffTone = !scenario || scenario.diff === 0 ? 'even' : scenario.diff > 0 ? 'profit' : 'loss'

  return (
    <Reveal as="section" className={`card whatif${enabled ? '' : ' is-disabled'}`} aria-labelledby="whatif-title">
      <Sprig className="sprig" />
      <div className="card-head">
        <span className="card-icon" aria-hidden="true"><Icon name="sun" /></span>
        <div>
          <p className="card-kicker">שלב 3</p>
          <h3 id="whatif-title" className="card-title">ומה אם...?</h3>
          <p className="card-desc">הזיזו את הסליידרים או הקלידו סכום מדויק כדי לבחון תרחישים. הנתונים שהזנתם לא ישתנו. אורחי הרזרבה ומתנות המשפחה נשארים כפי שהזנתם.</p>
        </div>
      </div>

      {!enabled && (
        <div className="alert alert-info alert-first">
          <Icon name="info" strokeWidth={2} />
          <p>{disabledReason}</p>
        </div>
      )}

      <div className="sliders">
        <Slider
          id="scenario-meal"
          label="המנה מתייקרת?"
          numberLabel="מחיר מנה בתרחיש (₪)"
          icon="dish"
          kind="money"
          value={meal} base={baseMeal} min={mealRange.min} max={mealRange.max} maxInput={MAX_MONEY} unit="₪"
          fillFrom={baseMeal}
          valueText={voiceText(meal, baseMeal, 'שקלים למנה')}
          scale={[formatMoney(mealRange.min), formatMoney(mealRange.max)]}
          hint={scenario && scenario.result.reserveMealsBilled > 0 && scenario.values.reserveMealPrice !== null ? `מנת רזרבה בתרחיש: ${formatMoney(scenario.values.reserveMealPrice)} (משתנה באותו אחוז)` : ''}
          disabled={!enabled}
          onChange={setMealOverride}
        />
        <Slider
          id="scenario-rate"
          label="פחות אורחים מגיעים?"
          numberLabel="אחוז הגעה בתרחיש (%)"
          icon="users"
          kind="rate"
          value={rate} base={baseRate} min={RATE_MIN} max={RATE_MAX} maxInput={100} unit="%"
          fillFrom={null}
          valueText={voiceText(rate, baseRate, 'אחוזי הגעה')}
          scale={[`${RATE_MIN}%`, '65%', '100%']}
          hint={scenario && `≈ ${formatNumber(scenario.result.baseGuests)} אורחים מגיעים (מתוך ${formatNumber(values.invitedGuests)})${scenario.result.reserveGuests > 0 ? ` + ${formatNumber(scenario.result.reserveGuests)} מהרזרבה` : ''}`}
          disabled={!enabled}
          onChange={setRateOverride}
        />
        <Slider
          id="scenario-gift"
          label="המתנות משתנות?"
          numberLabel="מתנה ממוצעת בתרחיש (₪)"
          icon="gift"
          kind="money"
          value={gift} base={baseGift} min={giftRange.min} max={giftRange.max} maxInput={MAX_MONEY} unit="₪"
          fillFrom={baseGift}
          valueText={voiceText(gift, baseGift, 'שקלים למתנה')}
          scale={[formatMoney(giftRange.min), formatMoney(giftRange.max)]}
          hint={scenario && scenario.values.reserveGift !== null && scenario.result.reserveGuests > 0 ? `מתנת אורח רזרבה בתרחיש: ${formatMoney(scenario.values.reserveGift)} (משתנה באותו אחוז)` : ''}
          disabled={!enabled}
          onChange={setGiftOverride}
        />
      </div>

      <div className="whatif-results" aria-live="polite">
        <div className={`w-tile tone-${scenario ? scenario.result.balanceStatus : 'even'}`} data-testid="scenario-balance">
          <p className="w-label">המאזן בתרחיש</p>
          <div className="w-value">
            {scenario ? (
              <><Icon name={status.icon} strokeWidth={2.4} /><span>{status.label}</span><bdi>{formatMoney(Math.abs(scenario.result.balance))}</bdi></>
            ) : '—'}
          </div>
        </div>
        <div className={`w-tile tone-${diffTone}`} data-testid="scenario-diff">
          <p className="w-label">לעומת המצב הנוכחי</p>
          <div className="w-value">
            {!scenario ? '—' : scenario.diff === 0 ? (
              <><Icon name="even" strokeWidth={2.4} /><span>ללא שינוי</span></>
            ) : (
              <>
                <Icon name={scenario.diff > 0 ? 'up' : 'down'} strokeWidth={2.4} />
                <span>{scenario.diff > 0 ? 'עלייה של' : 'ירידה של'}</span>
                <bdi>{formatMoney(Math.abs(scenario.diff))}</bdi>
              </>
            )}
          </div>
        </div>
        <button type="button" className="btn btn-ghost" onClick={reset} disabled={!enabled || isNeutral}>
          <Icon name="refresh" strokeWidth={2} />
          איפוס תרחיש
        </button>
      </div>
    </Reveal>
  )
}

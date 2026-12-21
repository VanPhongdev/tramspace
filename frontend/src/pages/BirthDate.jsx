import { useId, useState } from 'react'
import { CalendarDays } from 'lucide-react'
import { useApp } from '../lib/state'
import { copy } from '../lib/copy'

function display(iso, vi) {
  if (!iso) return ''
  const [year, month, day] = iso.split('-')
  return (vi ? [day, month, year] : [month, day, year]).join('/')
}

function parse(value, vi) {
  const [first, second, year] = value.split('/')
  if (year?.length !== 4 || year === '0000') return ''
  const iso = [year, vi ? second : first, vi ? first : second].join('-')
  const date = new Date(iso + 'T00:00:00Z')
  return Number.isFinite(date.getTime()) && date.toISOString().startsWith(iso) ? iso : ''
}

export default function BirthDate({ error }) {
  const { t, lang } = useApp()
  const vi = lang === 'vi'
  const id = useId()
  const [draft, setDraft] = useState({ value: '', vi })
  const iso = parse(draft.value, draft.vi)
  const value = iso ? display(iso, vi) : draft.value
  const hint = vi ? 'DD/MM/YYYY' : 'MM/DD/YYYY'
  const invalid = value.length === 10 && !iso
  return (
    <div className="field">
      <label htmlFor={id}>{t(copy.dateOfBirth)}</label>
      <div className="entry-date">
        <input
          id={id}
          required
          type="text"
          inputMode="numeric"
          placeholder={hint}
          pattern="[0-9]{2}/[0-9]{2}/[0-9]{4}"
          title={hint}
          value={value}
          aria-invalid={!!error || invalid}
          aria-describedby={error || invalid ? id + '-error' : undefined}
          ref={(node) => {
            node?.setCustomValidity(invalid ? t(copy.validDateAges13AndUp) : '')
          }}
          onChange={(e) => {
            const digits = e.target.value.replace(/\D/g, '').slice(0, 8)
            setDraft({
              vi,
              value: digits.replace(/^(\d{2})(\d)/, '$1/$2').replace(/^(\d{2}\/\d{2})(\d)/, '$1/$2'),
            })
          }}
        />
        <CalendarDays aria-hidden="true" />
        <input
          type="date"
          name="dob"
          value={iso}
          aria-label={t('Chọn ngày sinh trên lịch|Choose birth date from calendar')}
          onChange={(e) => setDraft({ vi, value: display(e.target.value, vi) })}
        />
      </div>
      {(error || invalid) && (
        <small className="error" id={id + '-error'}>
          {t(copy.validDateAges13AndUp)}
        </small>
      )}
    </div>
  )
}

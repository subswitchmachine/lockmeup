import { SLOT_GLYPH, SLOT_PAY_SYMBOLS, SLOT_SYMBOL_NAME, symbolFaces, type SlotRules, type SlotSymbol } from '../lib/slots'

const points = (v: number) => v.toLocaleString('en-US')

/**
 * What every line pays on a machine: a table of the symbols, then the rules
 * that don't fit in one. The machine shows it behind its Pays button and the
 * task editor under the wheel, so the two can't tell it differently. A wheel
 * is the user's to fill, so a symbol it doesn't have is left out.
 */
export function SlotPays({ rules }: { rules: SlotRules }) {
  const faces = symbolFaces(rules)
  const badge = (symbol: SlotSymbol) => (
    <span className={`slots-badge ${symbol}`} aria-hidden="true">
      {SLOT_GLYPH[symbol]}
    </span>
  )
  return (
    <div className="slots-paytable">
      <table>
        <thead>
          <tr>
            <th scope="col">Symbol</th>
            <th scope="col">On a wheel</th>
            <th scope="col">Two</th>
            <th scope="col">Three</th>
          </tr>
        </thead>
        <tbody>
          {SLOT_PAY_SYMBOLS.filter((symbol) => faces[symbol] > 0).map((symbol) => (
            <tr key={symbol}>
              <th scope="row">
                {badge(symbol)} {SLOT_SYMBOL_NAME[symbol][0]}
              </th>
              <td>{faces[symbol]}</td>
              <td>{points(rules.pair[symbol])}</td>
              <td>{points(rules.three[symbol])}</td>
            </tr>
          ))}
          {faces.key > 0 && (
            <tr>
              <th scope="row">{badge('key')} key</th>
              <td>{faces.key}</td>
              <td>wild</td>
              <td>{points(rules.jackpot)}</td>
            </tr>
          )}
          {faces.skull > 0 && (
            <tr>
              <th scope="row">{badge('skull')} skull</th>
              <td>{faces.skull}</td>
              <td>−{points(rules.skulls[1])}</td>
              <td>{rules.bust === 'all' ? 'lose all' : 'lose half'}</td>
            </tr>
          )}
        </tbody>
      </table>
      <ul>
        <li>A wheel has {rules.reel.length} faces. Only the middle row counts, and two of a symbol pay anywhere on it.</li>
        {faces.key > 0 && <li>A key is wild: it stands in for any symbol, so it always makes the best line it can.</li>}
        {faces.key > 0 && rules.sticky && <li>A key that lands stays put for the next spin.</li>}
        {faces.skull > 0 && (
          <li>
            A skull voids the line and costs {points(rules.skulls[0])} points. Your score never goes below
            zero.
          </li>
        )}
        {rules.streakCap > 1 && (
          <li>
            Wins in a row pay more: the second pays double
            {rules.streakCap > 2 && `, and every one after it ×${rules.streakCap}`}. A spin that pays nothing
            starts the run again.
          </li>
        )}
      </ul>
    </div>
  )
}

/**
 * The pays at a glance, for beside the machine: each line as the symbols that
 * make it and what it is worth, and nothing else. The rules that need words
 * stay behind the Pays button.
 */
export function SlotPaysBrief({ rules }: { rules: SlotRules }) {
  const faces = symbolFaces(rules)
  const combo = (symbol: SlotSymbol, count: number, worth: string) => (
    <span className="slots-combo">
      <span className="slots-combo-symbols" aria-hidden="true">
        {Array.from({ length: count }, (_, i) => (
          <span key={i} className={`slots-badge ${symbol}`}>
            {SLOT_GLYPH[symbol]}
          </span>
        ))}
      </span>
      <span className="slots-combo-worth" aria-hidden="true">
        {worth}
      </span>
    </span>
  )
  const bust = rules.bust === 'all' ? 'lose all' : 'lose half'
  return (
    <ul className="slots-brief">
      {SLOT_PAY_SYMBOLS.filter((symbol) => faces[symbol] > 0).map((symbol) => {
        const [one, many] = SLOT_SYMBOL_NAME[symbol]
        return (
          <li
            key={symbol}
            data-symbol={symbol}
            aria-label={`Two ${many}: ${points(rules.pair[symbol])}. Three ${many}: ${points(rules.three[symbol])}.`}
            title={one}
          >
            {combo(symbol, 2, points(rules.pair[symbol]))}
            {combo(symbol, 3, points(rules.three[symbol]))}
          </li>
        )
      })}
      {faces.key > 0 && (
        <li data-symbol="key" aria-label={`A key is wild. Three keys: ${points(rules.jackpot)}.`} title="key">
          {combo('key', 1, 'wild')}
          {combo('key', 3, points(rules.jackpot))}
        </li>
      )}
      {faces.skull > 0 && (
        <>
          <li
            data-symbol="skull"
            aria-label={`One skull: lose ${points(rules.skulls[0])}. Two skulls: lose ${points(rules.skulls[1])}.`}
            title="skull"
          >
            {combo('skull', 1, `−${points(rules.skulls[0])}`)}
            {combo('skull', 2, `−${points(rules.skulls[1])}`)}
          </li>
          <li data-symbol="skull" aria-label={`Three skulls: ${bust}.`} title="skull">
            <span />
            {combo('skull', 3, bust)}
          </li>
        </>
      )}
    </ul>
  )
}

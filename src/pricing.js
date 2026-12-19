// ECMAScript only: the same pure rules run in a browser or on a JS server.
// A client quote is not authoritative. Choose agent, office and time from an
// authenticated server context and recompute on the server before persistence.
const directions = new Set(['FR-MA', 'MA-FR'])
const currencies = new Set(['EUR', 'MAD'])
const MAX_GRAMS = 100_000_000 // 100,000 kg, matching the parcel model.
const MAX_MINOR = 1_000_000_000
const cleanKey = (value) => typeof value === 'string' && /^[a-zA-Z0-9][a-zA-Z0-9_.:-]{0,127}$/.test(value) ? value : null
const integer = (value, min, max) => Number.isSafeInteger(value) && value >= min && value <= max
const time = (value) => typeof value === 'string' &&
  /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(value) &&
  Number.isFinite(Date.parse(value)) && new Date(value).toISOString() === value

export function tariffCityKey(value) {
  if (typeof value !== 'string' || value.length > 100 || /[\u0000-\u001f\u007f]/.test(value)) return null
  return value.normalize('NFKD').replace(/\p{M}/gu,'').toLowerCase().trim().replace(/\s+/gu,' ') || null
}

function decimalInteger(value, decimals, max) {
  if (typeof value !== 'string') return null
  const match = /^(\d{1,9})(?:[,.](\d{1,3}))?$/.exec(value.trim())
  if (!match || (match[2]?.length ?? 0) > decimals) return null
  const rest = match[2] ?? ''
  const integerValue = Number(match[1]) * 10**decimals + Number(rest.padEnd(decimals,'0'))
  return integer(integerValue,0,max) ? integerValue : null
}
export function kilogramsToGrams(value) {
  const grams = decimalInteger(value,3,MAX_GRAMS)
  return grams === 0 ? null : grams
}
export const moneyToMinor = value => decimalInteger(value,2,MAX_MINOR)

export function validateTariffRule(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new TypeError('Règle tarifaire invalide.')
  const id = cleanKey(value.id), officeId = cleanKey(value.officeId)
  const agentId = value.agentId == null ? null : cleanKey(value.agentId)
  const city = value.city == null ? null : tariffCityKey(value.city)
  const { direction,currency,rateMinorPerKg,minimumMinor,minimumMode=null,active=true,validFrom=null,validUntil=null } = value
  if (!id || !officeId || (value.agentId != null && !agentId) || (value.city != null && !city)
      || !directions.has(direction) || !currencies.has(currency) || (minimumMode!==null&&minimumMode!=='per_parcel'&&minimumMode!=='per_deposit') || typeof active !== 'boolean'
      || !integer(rateMinorPerKg,0,MAX_MINOR) || !integer(minimumMinor,0,MAX_MINOR)
      || (validFrom !== null && !time(validFrom)) || (validUntil !== null && !time(validUntil))
      || (validFrom && validUntil && validUntil <= validFrom)) throw new TypeError('Règle tarifaire invalide.')
  return {id,officeId,agentId,city,direction,currency,rateMinorPerKg,minimumMinor,minimumMode,active,validFrom,validUntil}
}

const none = reason => ({ok:false,reason})
export function quoteParcelPrice({rules,officeId,agentId=null,city,direction,weightGrams,at} = {}) {
  const cityKey = tariffCityKey(city)
  if (!cleanKey(officeId) || (agentId !== null && !cleanKey(agentId)) || !cityKey || !directions.has(direction)
      || !time(at) || !integer(weightGrams,1,MAX_GRAMS)) return none('invalid_input')
  if (!Array.isArray(rules)) return none('invalid_rules')
  let normalized
  try { normalized=rules.map(validateTariffRule) } catch { return none('invalid_rules') }
  if (normalized.length !== Object.keys(normalized).length || normalized.length !== new Set(normalized.map(rule=>rule?.id)).size)
    return none('invalid_rules')

  const ranks = new Map()
  for (const rule of normalized) {
    if (!rule.active || rule.officeId !== officeId || rule.direction !== direction ||
        (rule.validFrom && at < rule.validFrom) || (rule.validUntil && at >= rule.validUntil) ||
        (rule.agentId !== null && rule.agentId !== agentId) || (rule.city !== null && rule.city !== cityKey)) continue
    const rank = (rule.agentId === null ? 0 : 2) + (rule.city === null ? 0 : 1)
    const group = ranks.get(rank) ?? []
    group.push(rule)
    ranks.set(rank,group)
  }
  if (!ranks.size) return none('no_rule')
  const best = ranks.get(Math.max(...ranks.keys()))
  if (best.length !== 1) return none('ambiguous_rules')
  const rule = best[0]
  // Centimes = (grams * centimes/kg) / 1000, rounded to the closest centime,
  // exactly half rounded up, then office minimum. No binary currency floats.
  const baseMinor = Number((BigInt(weightGrams) * BigInt(rule.rateMinorPerKg) + 500n) / 1000n)
  const totalMinor = Math.max(baseMinor,rule.minimumMinor)
  const snapshot = Object.freeze({
    version:1,kind:'tariff_estimate',calculatedAt:at,officeId,agentId,direction,city:cityKey,weightGrams,
    ruleId:rule.id,scope:['office_default','office_city','agent_default','agent_city'][Math.max(...ranks.keys())],
    rateMinorPerKg:rule.rateMinorPerKg,minimumMinor:rule.minimumMinor,minimumMode:rule.minimumMode,currency:rule.currency,
    baseMinor,totalMinor,minimumApplied:totalMinor>baseMinor
  })
  return {ok:true,snapshot}
}

// A deposit shares one departure office, agent, direction and destination.
// Require an explicit minimum policy; no guessed billing behavior.
export function quoteDepositPrice({parcelWeights,minimumMode,...context} = {}) {
 if (!Array.isArray(parcelWeights)||parcelWeights.length<1||parcelWeights.length>6||
     parcelWeights.some(weight=>!integer(weight,1,MAX_GRAMS))) return none('invalid_input')
 const lines=[]
 for(const weightGrams of parcelWeights){
  const quote=quoteParcelPrice({...context,weightGrams})
  if(!quote.ok)return quote
  lines.push(quote.snapshot)
 }
 const representative=lines[0];
 if(representative.minimumMode&&minimumMode&&representative.minimumMode!==minimumMode)return none('minimum_mode_mismatch')
 minimumMode=representative.minimumMode||minimumMode
 if (minimumMode!=='per_parcel'&&minimumMode!=='per_deposit') return none('minimum_mode_required')
 const weightGrams=parcelWeights.reduce((a,b)=>a+b,0)
 const baseMinor=minimumMode==='per_parcel'?lines.reduce((sum,line)=>sum+line.baseMinor,0):
  Number((BigInt(weightGrams)*BigInt(representative.rateMinorPerKg)+500n)/1000n)
 const totalMinor=minimumMode==='per_parcel'?lines.reduce((sum,line)=>sum+line.totalMinor,0):
  Math.max(baseMinor,representative.minimumMinor)
 const {ruleId,currency,rateMinorPerKg,minimumMinor,calculatedAt,officeId,agentId,direction,city}=representative
 return {ok:true,snapshot:Object.freeze({
  version:1,kind:'deposit_tariff_estimate',minimumMode,parcelWeights:Object.freeze([...parcelWeights]),weightGrams,
  parcelCount:lines.length,ruleId,currency,rateMinorPerKg,minimumMinor,calculatedAt,officeId,agentId,direction,city,
  baseMinor,totalMinor,minimumApplied:totalMinor>baseMinor
 })}
}

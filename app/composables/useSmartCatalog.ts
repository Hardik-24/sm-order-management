export type PortalTemplate = 'SHEET' | 'HARDWARE' | 'APPLIANCE' | 'HIDDEN'

export type PortalCategory =
  | 'Plywood'
  | 'MDF / HDHMR'
  | 'Laminates'
  | 'Doors'
  | 'Hardware'
  | 'Adhesives'
  | 'Appliances'

export interface SmartProduct {
  raw: any
  id: string
  sku: string
  rawName: string
  rawCategory: string
  portalTemplate: PortalTemplate
  portalCategory: PortalCategory
  isPortalVisible: boolean
  displayTitle: string
  displaySubtitle: string
  variantLabel: string
  groupKey: string
  searchTags: string
  tokens: string[]
  stock: number
  price: number
  unit: string
  taxRate: number
  sqftPerUnit: number | null
}

const PLYWOOD_CATS = new Set([
  'GREENPLY', 'GREENPANEL PLY', 'CENTURY', 'CENTURY PP', 'KITPLY', 'BIRCH PLY',
  'FLEXI PLY', 'IMP PLY', 'RT PLYWOOD', 'VIR PLY', '25MM PLY',
  'DECORATIVE VENEER PLYWOOD', 'LVL BOARDS', 'RUBBER WOOD BOARDS'
])

const MDF_HDHMR_CATS = new Set([
  'HDHMR GR', 'HDHMR PRELAM GR', 'DURA DHDHMR', 'EXCEL PRO',
  'MDF INTERIOR GR', 'MDF EXTERIOR GR', 'MDF PRELAM INTERIOR GR', 'MDF PRELAM EXTERIOR GR',
  'MDF ACRYLIC', 'MDF BOILO', 'MDF FSB', 'PARTICLE BOARD', '3LAYER SPB BOARDS',
  'WPC BOARDS', 'K BOARD', 'RELWOOD', 'SOFT BOARDS', 'VRINDA', 'WIGWAM', 'XYLO BOARDS'
])

const LAMINATE_CATS = new Set(['0.7MM LAM', '0.8MM LAM', '1MM LAM', 'REHAU LAMINATE', 'CORIAN'])

const DOOR_CATS = new Set([
  'DOORS', 'FLUSH DOORS', 'HDHMR DOORS', 'MOISTRO DOORS', 'PRELAM FLUSH DOOR', 'PROVN FLUSH DOOR'
])

const ADHESIVE_CATS = new Set([
  'FV OTH', 'FV RUBBER ADHESIVES', 'FV SYNTHETIC RESIN ADHESIVES',
  'REHAU ADHESIVE', 'JOWAT', '3M ADHESIVES', 'MONOCOAT', 'POLO'
])

const APPLIANCE_CATS = new Set([
  'HR AC', 'HR BUR', 'HR HOOD', 'HR MW', 'HR PANEL', 'HR REF', 'HR SAP', 'HR WH', 'HR WM',
  'REHAU ROLLER SHUTTER'
])

const HIDDEN_CATS = new Set(['Services', 'DISPLAY SHOWROOM', 'MACHINE'])

function titleCaseClean(str: string): string {
  const KEEP_UPPER = new Set([
    'MDF', 'HDHMR', 'BSL', 'OSL', 'BSB', 'BWP', 'BWR', 'MR', 'WPC', 'LVL', 'PVC',
    'FSB', 'TV', 'AC', 'LED', 'AI', 'WIFI', '4K', 'SAM', 'AGB', 'SFS', '3M', 'SA', 'SS', 'MS'
  ])
  return str
    .split(/\s+/)
    .filter(Boolean)
    .map((word) => {
      const bare = word.replace(/[^A-Za-z0-9]/g, '').toUpperCase()
      if (KEEP_UPPER.has(bare)) return word.toUpperCase()
      if (/^\d+(\.\d+)?(mm|cm|m|kg|g|ml|l|w|v)$/i.test(word)) return word.toLowerCase()
      if (/^\d+[xX]\d+/.test(word)) return word.toLowerCase()
      if (/^[A-Z0-9\-]+$/.test(word) && word.length <= 4 && /\d/.test(word)) return word
      return word.charAt(0).toUpperCase() + word.slice(1).toLowerCase()
    })
    .join(' ')
}

function detectBrandAndCleanName(name: string, cat: string): { brand: string; cleaned: string; aliases: string[] } {
  let cleaned = name.trim()
  const aliases: string[] = []
  let brand = ''

  // Check parenthetical brand tags first: (ACTION), (GREEN), (GREEN PLY)
  if (/\(ACTION\)/i.test(cleaned)) {
    brand = 'Action Tesa'
    cleaned = cleaned.replace(/\(ACTION\)/gi, '')
    aliases.push('action', 'tesa', 'action tesa')
  } else if (/\(GREEN\s*PLY\)/i.test(cleaned)) {
    brand = 'Greenply'
    cleaned = cleaned.replace(/\(GREEN\s*PLY\)/gi, '')
    aliases.push('greenply', 'gp')
  } else if (/\(GREEN\)/i.test(cleaned)) {
    brand = 'Greenpanel'
    cleaned = cleaned.replace(/\(GREEN\)/gi, '')
    aliases.push('green', 'greenpanel')
  }

  // Prefix-based brands
  if (!brand) {
    if (/^BL\b/i.test(cleaned) || cat === 'BLUM') {
      brand = 'Blum'
      cleaned = cleaned.replace(/^BL\b\s*/i, '')
      aliases.push('blum', 'bl')
    } else if (/^HF\b/i.test(cleaned) || cat === 'HAFELE' || cat === 'HF ARCH HW') {
      brand = 'Hafele'
      cleaned = cleaned.replace(/^HF\b\s*/i, '')
      aliases.push('hafele', 'hf')
    } else if (/^FV\b/i.test(cleaned) || /^FEVICOL\b/i.test(cleaned) || cat.startsWith('FV ')) {
      brand = 'Fevicol'
      cleaned = cleaned.replace(/^(FV|FEVICOL)\b\s*/i, '')
      aliases.push('fevicol', 'fv', 'pidilite', 'adhesive', 'glue')
    } else if (/^MC\b/i.test(cleaned) || cat === 'MONOCOAT') {
      brand = 'Rubio Monocoat'
      cleaned = cleaned.replace(/^MC\b\s*/i, '')
      aliases.push('monocoat', 'rubio', 'mc', 'oil', 'wax')
    } else if (/^SAM\b/i.test(cleaned) || cat === 'SAMSUNG') {
      brand = 'SAM'
      cleaned = cleaned.replace(/^SAM\b\s*/i, '')
      aliases.push('sam', 'samsung', 'screw', 'screws')
    } else if (/^RH\b/i.test(cleaned) || cat.startsWith('REHAU')) {
      brand = 'Rehau'
      cleaned = cleaned.replace(/^RH\b\s*/i, '')
      aliases.push('rehau', 'rh')
    } else if (/^H[-\s]/i.test(cleaned) || /^HR\b/i.test(cleaned) || cat.startsWith('HR ')) {
      brand = 'Haier'
      cleaned = cleaned.replace(/^(HR|H)[-\s]+/i, '')
      aliases.push('haier', 'hr')
    } else if (/^3M\b/i.test(cleaned) || cat.startsWith('3M ')) {
      brand = '3M'
      cleaned = cleaned.replace(/^3M\b\s*/i, '')
      aliases.push('3m')
    } else if (/^JY\b/i.test(cleaned) || cat.startsWith('JY ')) {
      const sub = cat.replace(/^JY\s+/i, '').trim()
      brand = sub === 'TITUS' ? 'Titus' : sub === 'VIEFE' ? 'Viefe' : sub === 'SC HERRAJES' ? 'SC Herrajes' : sub
      cleaned = cleaned.replace(/^JY\b\s*/i, '')
      aliases.push('jy', sub.toLowerCase())
    } else if (/\bGP\b/i.test(cleaned) || cat === 'GREENPLY') {
      brand = 'Greenply'
      cleaned = cleaned.replace(/\bGP\b\s*/gi, '')
      aliases.push('greenply', 'gp')
    } else if (/\bCTY\b/i.test(cleaned) || cat.startsWith('CENTURY')) {
      brand = 'CenturyPly'
      cleaned = cleaned.replace(/\bCTY\b\s*/gi, '')
      aliases.push('century', 'centuryply', 'cty')
    } else if (cat === 'KITPLY') {
      brand = 'Kitply'
      aliases.push('kitply')
    } else if (cat === 'WIGWAM') {
      brand = 'Wigwam'
      aliases.push('wigwam')
    } else if (cat === 'GREENPANEL PLY') {
      brand = 'Greenpanel'
      aliases.push('greenpanel')
    } else if (cat === 'RELWOOD') {
      brand = 'Relwood'
      aliases.push('relwood')
    } else if (cat === 'JOWAT') {
      brand = 'Jowat'
      aliases.push('jowat')
    } else if (cat === 'VERITAS') {
      brand = 'Veritas'
      aliases.push('veritas')
    } else if (cat === 'DURA DHDHMR') {
      brand = 'Dura'
      aliases.push('dura', 'hdhmr')
    } else if (cat === 'EXCEL PRO') {
      brand = 'Excel Pro'
      aliases.push('excel')
    } else if (cat === 'MOISTRO DOORS') {
      brand = 'Action Tesa'
      aliases.push('moistro', 'action', 'tesa')
    }
  }

  return { brand, cleaned: cleaned.replace(/\s+/g, ' ').trim(), aliases }
}

function classifyCategory(name: string, cat: string): { portalCategory: PortalCategory; portalTemplate: PortalTemplate } {
  if (HIDDEN_CATS.has(cat) || /^(Bank Charges|CATALOGUE\b)/i.test(name)) {
    return { portalCategory: 'Hardware', portalTemplate: 'HIDDEN' }
  }
  if (APPLIANCE_CATS.has(cat)) {
    return { portalCategory: 'Appliances', portalTemplate: 'APPLIANCE' }
  }
  if (DOOR_CATS.has(cat) || /\b(FLUSH\s*DOOR|HDHMR\s*DOORS?|MOISTRO\s*DOORS?)\b/i.test(name)) {
    return { portalCategory: 'Doors', portalTemplate: 'SHEET' }
  }
  if (LAMINATE_CATS.has(cat) || /\bLAMINATE\b/i.test(name)) {
    return { portalCategory: 'Laminates', portalTemplate: 'SHEET' }
  }
  if (PLYWOOD_CATS.has(cat)) {
    return { portalCategory: 'Plywood', portalTemplate: 'SHEET' }
  }
  if (MDF_HDHMR_CATS.has(cat)) {
    return { portalCategory: 'MDF / HDHMR', portalTemplate: 'SHEET' }
  }
  if (ADHESIVE_CATS.has(cat)) {
    return { portalCategory: 'Adhesives', portalTemplate: 'HARDWARE' }
  }
  return { portalCategory: 'Hardware', portalTemplate: 'HARDWARE' }
}

export function transformProductToSmart(p: any): SmartProduct {
  const rawName = String(p?.name || '').trim()
  const sku = String(p?.sku || '').trim()
  const rawCategory = String(p?.category?.name || p?.categoryName || 'GENERAL').trim()
  const unit = String(p?.unit || 'Nos.').trim()

  const { portalCategory, portalTemplate } = classifyCategory(rawName, rawCategory)
  const isPortalVisible = portalTemplate !== 'HIDDEN' && p?.isBusySynced !== false

  const { brand, cleaned, aliases } = detectBrandAndCleanName(rawName, rawCategory)
  const extraTags = [...aliases]

  let displayTitle = rawName
  let displaySubtitle = [rawCategory, unit].filter(Boolean).join(' • ')
  let variantLabel = ''
  let groupKey = p.id
  let sqftPerUnit: number | null = null

  if (portalTemplate === 'SHEET') {
    let work = cleaned

    // Extract thickness (e.g. 16.5MM, 06MM, 0.82, or leading "11 " / "1.7 " / "30 ")
    let thickness = ''
    const mmMatch = work.match(/\b0*(\d+(?:\.\d+)?)\s*MM\b/i)
    if (mmMatch) {
      thickness = `${mmMatch[1]}mm`
      work = work.replace(mmMatch[0], ' ')
    } else {
      const leadNumMatch = work.match(/^0*(\d+(?:\.\d+)?)(?=\s+[A-Z])/i)
      if (leadNumMatch) {
        thickness = `${leadNumMatch[1]}mm`
        work = work.slice(leadNumMatch[0].length)
      } else {
        const parenThick = work.match(/\(0*(\d+(?:\.\d+)?)\)/)
        if (parenThick && Number(parenThick[1]) <= 40) {
          thickness = `${parenThick[1]}mm`
          work = work.replace(parenThick[0], ' ')
        }
      }
    }
    if (thickness) extraTags.push(thickness, thickness.replace('mm', ''))

    // Extract size (e.g. 8x4, 8x6, 81x30, 2.44mx1.22m)
    let size = ''
    const sizeMatch = work.match(/\b(\d+(?:\.\d+)?m?\s*[xX*]\s*\d+(?:\.\d+)?m?)\b/)
    if (sizeMatch) {
      size = sizeMatch[1].replace(/\s+/g, '').toLowerCase()
      if (portalCategory === 'Doors' && !size.includes('m')) {
        variantLabel = `${size}"`
        size = `${size}"`
      } else if (size.includes('2.44mx1.22m')) {
        size = '8x4 (2.44x1.22m)'
      }
      work = work.replace(sizeMatch[0], ' ')
    } else {
      // Fallback: check SKU for 8X4 / 7X4 / 8X6
      const skuSize = sku.match(/(8X4|8X6|7X4|7X3|6X4)/i)
      if (skuSize) size = skuSize[1].toLowerCase()
    }
    if (size) {
      extraTags.push(size)
      if (size.includes('2.44mx1.22m')) {
        sqftPerUnit = 32
      } else {
        const dims = size.replace('"', '').split(/[xX*]/)
        if (dims.length === 2) {
          const d1 = parseFloat(dims[0] || '')
          const d2 = parseFloat(dims[1] || '')
          if (d1 > 0 && d2 > 0) {
            if (portalCategory === 'Doors' || d1 > 20 || d2 > 20) {
              // Inches (e.g. 84x33") -> sq.ft.
              sqftPerUnit = Number(((d1 * d2) / 144).toFixed(2))
            } else {
              // Feet (e.g. 8x4 = 32, 8x6 = 48, 7x4 = 28)
              sqftPerUnit = Number((d1 * d2).toFixed(2))
            }
          }
        }
      }
    }

    // Extract shade/code (#3017, #473, 5001P, KP-3003)
    let shade = ''
    const codeMatch = work.match(/(#[A-Za-z0-9\-]+|\(KP-\d+\)|\b\d{4}[A-Z]?\b)/i)
    if (codeMatch && !/^(710|303)$/.test(codeMatch[1])) {
      shade = codeMatch[1].replace(/[()]/g, '')
      if (!variantLabel) variantLabel = shade
      work = work.replace(codeMatch[0], ' ')
    }

    // Expand trade shorthand into readable labels while keeping key trade terms
    work = work
      .replace(/\bHDWR\b/gi, 'HDHMR')
      .replace(/\bPRELAM\b/gi, 'Prelam')
      .replace(/\bINT\b/gi, 'Interior')
      .replace(/\bEXT\b/gi, 'Exterior')
      .replace(/\bPLPB\b/gi, 'Prelam Particle Board')
      .replace(/\bSPB\b/gi, 'Particle Board')
      .replace(/\bVN\s*PY\b/gi, 'Decorative Veneer Ply')
      .replace(/\bBB\b/gi, 'Blockboard')
      .replace(/\bPLY\b/gi, 'Plywood')
      .replace(/\bGR\b/gi, '')
      .replace(/\bOTH\b/gi, '')
      .replace(/\s+/g, ' ')
      .trim()

    if (/hdhmr|hdwr/i.test(rawName)) extraTags.push('hdhmr', 'hdwr', 'high density')
    if (/\bbwp\b|710|boilo/i.test(rawName)) extraTags.push('bwp', '710', 'waterproof', 'marine')
    if (/\bmr\b|303/i.test(rawName)) extraTags.push('mr', '303', 'commercial')
    if (/\bbsl\b/i.test(rawName)) extraTags.push('bsl', 'both side laminate')
    if (/\bosl\b/i.test(rawName)) extraTags.push('osl', 'one side laminate')
    if (/\bbsb\b/i.test(rawName)) extraTags.push('bsb', 'both side balance')
    if (/laminate|lam\b/i.test(rawName + ' ' + rawCategory)) extraTags.push('lam', 'laminate', 'mica', 'sunmica')

    // Extract trade badges (BSL, OSL, BSB, BWP, MR) to put cleanly after dash
    const badges: string[] = []
    for (const tag of ['Prelam', 'BSL', 'OSL', 'BSB', 'BWP', 'BWR', 'MR']) {
      const re = new RegExp(`\\b${tag}\\b`, 'i')
      if (re.test(work)) {
        badges.push(tag === 'Prelam' ? 'Prelam' : tag.toUpperCase())
        work = work.replace(re, ' ')
      }
    }
    work = work.replace(/\s+/g, ' ').trim()

    const corePart = titleCaseClean(work || rawCategory)
    const leftSide = [brand, thickness, corePart].filter(Boolean).join(' ')
    const rightSide = badges.length > 0 ? ` — ${badges.join(' ')}` : ''
    displayTitle = `${leftSide}${rightSide}`.trim()

    const subParts = [shade, size, unit].filter(Boolean)
    displaySubtitle = subParts.length > 0 ? subParts.join(' • ') : rawCategory

    if (portalCategory === 'Doors' && variantLabel) {
      groupKey = `door::${brand}::${thickness}::${corePart}::${badges.join('-')}`
    } else if (portalCategory === 'Laminates' && shade) {
      groupKey = `lam::${brand}::${thickness}::${corePart}::${size}`
    }
  } else if (portalTemplate === 'HARDWARE') {
    let work = cleaned
      // Strip 6-8 digit HSN codes inside parentheses e.g. (39203090), (7604)
      .replace(/\(\d{4,8}\)/g, ' ')
      .replace(/\bDR\b/gi, 'Door')
      .replace(/\bAC\b/gi, 'Acoustic')
      .replace(/\bSFTY\b/gi, 'Safety')
      .replace(/\bLBX\b/gi, 'Legrabox')
      .replace(/\bPOUT\b/gi, 'Pull-Out')
      .replace(/\bPSINK\b/gi, 'Under-Sink')
      .replace(/\bHT\s*M\b/gi, 'Height M')
      .replace(/\bGMS\b/gi, 'g')
      .replace(/\bGRAM\b/gi, 'g')
      .replace(/\bLTR\b/gi, 'L')
      .replace(/\b(\d+)D\b/g, '$1°')
      .replace(/\s+/g, ' ')
      .trim()

    if (/edgeband|edge\s*band/i.test(rawName)) {
      work = work.replace(/\bGR\b/gi, 'Grey').replace(/\bPL\b/gi, 'Plain')
      extraTags.push('edgeband', 'edge band', 'pvc tape', 'tape')
    }
    if (/hinge/i.test(work)) extraTags.push('hinge', 'hinges', 'kabja')
    if (/0°\s*crank|0\s*crank/i.test(rawName)) extraTags.push('0 crank', 'zero crank', 'straight')
    if (/8\s*crank/i.test(rawName)) extraTags.push('8 crank', 'half overlay')
    if (/16\s*crank/i.test(rawName)) extraTags.push('16 crank', 'inset')
    if (/screw/i.test(work)) extraTags.push('screw', 'screws', 'chipboard')

    // Extract pack/spec tags for Line 2
    const specs: string[] = []
    const specMatches = work.match(/\b\d+(?:\.\d+)?(?:\s*[xX]\s*\d+(?:\.\d+)?)?\s*(?:mm|cm|m|ml|l|kg|g|°|deg)\b|\(\d+\/[A-Za-z]+\)|\b\d+N\/CS\b/gi)
    if (specMatches) {
      for (const m of specMatches) {
        specs.push(m.replace(/[()]/g, '').trim())
      }
    }

    displayTitle = [brand, titleCaseClean(work)].filter(Boolean).join(' ')
    displaySubtitle = [...new Set([...specs, unit])].filter(Boolean).join(' • ')
  } else if (portalTemplate === 'APPLIANCE') {
    const work = cleaned.replace(/\s+/g, ' ').trim()
    displayTitle = [brand, titleCaseClean(work)].filter(Boolean).join(' ')
    displaySubtitle = [rawCategory, unit].filter(Boolean).join(' • ')
  }

  const searchBlob = [
    displayTitle,
    displaySubtitle,
    rawName,
    sku,
    rawCategory,
    brand,
    ...extraTags
  ]
    .filter(Boolean)
    .join(' ')
    .toLowerCase()

  const tokens = Array.from(new Set(searchBlob.split(/[\s,•—/|()]+/).filter(Boolean)))

  return {
    raw: p,
    id: p.id,
    sku,
    rawName,
    rawCategory,
    portalTemplate,
    portalCategory,
    isPortalVisible,
    displayTitle,
    displaySubtitle,
    variantLabel,
    groupKey,
    searchTags: searchBlob,
    tokens,
    stock: Number(p?.stock || 0),
    price: Number(p?.price || 0),
    unit,
    taxRate: Number(p?.taxRate ?? 18),
    sqftPerUnit
  }
}

export function matchesSmartQuery(item: SmartProduct, query: string): boolean {
  const q = query.trim().toLowerCase()
  if (!q) return true
  const qTokens = q.split(/\s+/).filter(Boolean)
  return qTokens.every((t) => item.searchTags.includes(t))
}

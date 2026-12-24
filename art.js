/* Original counter silhouettes and line plates. No fonts, external files or SVG IDs. */
(() => {
  'use strict'
  const marks = {
    armor: `
      <path d="M1 25 3 16h11l2-5 5-3V6h4V3h11v3h5l4 4h5v1l20-2V8h5v5h-5v-1l-20 2v2h-5l1 2h7l9 7Z"/>
      <path fill-rule="evenodd" d="M2 28h60l-7 9-4 2H12l-5-3Zm9 3a2.5 2.5 0 1 0 5 0 2.5 2.5 0 1 0-5 0m9 2a2.8 2.8 0 1 0 5.6 0 2.8 2.8 0 1 0-5.6 0m9 0a2.8 2.8 0 1 0 5.6 0 2.8 2.8 0 1 0-5.6 0m9 0a2.8 2.8 0 1 0 5.6 0 2.8 2.8 0 1 0-5.6 0m9-2a2.5 2.5 0 1 0 5 0 2.5 2.5 0 1 0-5 0"/>
    `,
    motor: `
      <path fill-rule="evenodd" d="M1 23V8l4-4h36l3 3v17h2V6h12l5 11 10 1v9h2v4h-6a8 8 0 0 0-16 0H27a8 8 0 0 0-16 0H1v-5h43v-3H1Zm49-14v8h9l-3-8Z"/>
      <path fill-rule="evenodd" d="M12 32a7 7 0 1 1 14 0 7 7 0 1 1-14 0m5 0a2 2 0 1 0 4 0 2 2 0 1 0-4 0m37 0a7 7 0 1 1 14 0 7 7 0 1 1-14 0m5 0a2 2 0 1 0 4 0 2 2 0 1 0-4 0"/>
    `,
    guns: `
      <path d="M1 35h5l22-13-4-5 18-7-1-6 5-2 4 7 19-7-1-1h6l2 5-6 2-1-1-18 7-2 5-10 4-5-2-3 4-19 11v3H1Z"/>
      <path fill-rule="evenodd" d="M29 29a11 11 0 1 1 22 0 11 11 0 1 1-22 0m11-7a7 7 0 1 0 0 14 7 7 0 1 0 0-14"/>
      <path stroke="currentColor" stroke-width="2.4" d="M40 21v16m-8-8h16m-14-6 12 12m0-12-12 12"/>
    `,
    infantry: `
      <path d="M10 9q0-6 6-6t6 6h2v2h-3l-1 5h-3l1 2 7 1 9-7 1 2-7 6v3h-4l-6 1-1 3 5 3 3 7 3 1v2h-7l-3-7-5-2-7 8H0v-2l4-1 5-10H5V14l4-1 3 1-1-3H8V9Z"/>
      <path d="M45 6q0-5 6-5t6 5h2v2h-3l-1 6h-3l1 2 7 1L74 6l2 2-11 9v3l-4 2-8 1v3l5 3 4 8 4 1v2h-8l-4-7-6-2-9 9h-6v-2l4-2 7-11h-5V11l4-1 4 1-1-3h-3V6Z"/>
    `
  }
  // Silhouettes stay monochrome. The same paths are used over both counter colours.
  const formation = { X1:'armor', X2:'armor', X3:'armor', X4:'motor', X5:'infantry', X6:'infantry', X7:'guns',
    B1:'armor', B2:'armor', B3:'armor', B4:'motor', B5:'infantry', B6:'infantry', B7:'guns' }
  const known = (type, id) => typeof id === 'string' && Object.hasOwn(formation, id) && formation[id] === type
  function cutout(d) { return '<path fill-rule="evenodd" d="' + d + '"/>' }
  function tread(start, end, count, radius) {
    let path = 'M' + start + ' 27H' + end + 'l-8 12H' + (start + 8) + 'Z'
    for (let i = 0; i < count; i++) {
      const x = Math.round(start + 10 + i * (end - start - 20) / (count - 1)) - radius
      path += 'M' + x + ' 33a' + radius + ' ' + radius + ' 0 1 0 ' + (2 * radius) +
        ' 0a' + radius + ' ' + radius + ' 0 1 0 ' + (-2 * radius) + ' 0Z'
    }
    return cutout(path)
  }
  const variants = {
    X1: marks.armor,
    X2: cutout('M2 25v-8h12V9h9V6h4V2h11v4h8l6 6h15v-1h6v7h-6v-1H52v2h9l8 6Z') + tread(2,69,8,2),
    X3: cutout('M6 25v-5l13-3h6V8l5-4h15l4 3h5v3h17v3H54v3h-5v2h8l3 4h6v3Z') + tread(5,67,6,2),
    B1: cutout('M1 25v-7h12l7-6h2V9h10V6h6v3h4l8 5 23-5 2 3-24 6h6l10 7Z') + tread(1,67,5,3.6),
    B2: cutout('M3 25v-7l9-2 4-6h4l1-6 4-2h11l5 3 19-2v3L41 8v3h8l5 4h21v5H55l6 5Z') + tread(3,62,6,2),
    B3: cutout('M7 25v-7h10l4-4V7h5V2h14v4h6v4l23-4v3l-23 5v2h6l4 5 6 4Z') + tread(6,63,4,3.3),
    X4: marks.motor + cutout('M29 32a7 7 0 1 0 14 0a7 7 0 1 0-14 0m5 0a2 2 0 1 0 4 0a2 2 0 1 0-4 0'),
    B4: cutout('M3 23V7l4-4h35l3 4v16ZM47 6h19l4 9v11h4v5h-6a8 8 0 0 0-16 0H26a8 8 0 0 0-16 0H3v-5h44Zm5 4v8h14l-3-8Z') +
      cutout('M11 32a7 7 0 1 0 14 0a7 7 0 1 0-14 0m5 0a2 2 0 1 0 4 0a2 2 0 1 0-4 0m37 0a7 7 0 1 0 14 0a7 7 0 1 0-14 0m5 0a2 2 0 1 0 4 0a2 2 0 1 0-4 0'),
    X5: marks.infantry + cutout('M2 12h8v10H2Zm34-3h9v10h-9Z'),
    X6: cutout('M7 14q1-6 6-5t6 6h2v2h-3v5h-4l1 2h6l9-7 1 2-8 8h-8l9 2 2 8 3 1v2h-8l-2-7-7 2-3 4H0v-3l5-1 1-7H3V19h7v-2H6v-3Z') +
      cutout('M45 6q0-5 6-5t6 5h2v2h-3v6h-4l3 2 7-2-1-4 5-1 1 4 8-2 1 3-12 4v3l-11 2v3l5 3 4 8 4 1v2h-8l-4-7-6-2-9 9h-6v-2l4-2 7-11h-5V11l4-1 4 1-1-3h-3V6Z'),
    B5: marks.infantry + cutout('M6 8h20v3H6Zm34-3h21v3H40Z'),
    B6: marks.infantry + cutout('M10 2h12v7H10Zm35-2h12v7H45ZM10 8h4v9H9Zm35-2h4v9h-6Z'),
    X7: marks.guns,
    B7: cutout('M3 33h10l16-12-2-4 14-3-2-9h5l5 8 25-4v4l-26 6-4 5H31l-15 9h8v4H3ZM26 37h32v3H26Z') +
      cutout('M27 28a11 11 0 1 0 22 0 11 11 0 1 0-22 0m7 0a4 4 0 1 0 8 0 4 4 0 1 0-8 0')
  }
  const icon = (type, id) => '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 76 40" fill="currentColor" aria-hidden="true">' +
    (known(type, id) ? variants[id] : Object.hasOwn(marks, type) ? marks[type] : marks.armor) + '</svg>'

  const ink = '#38392d', deep = '#292d26', mid = '#a49b7c', sand = '#d3c6a1', light = '#eee3c5'
  const rust = '#a34d30', slate = '#788583', olive = '#7b7d51', ivory = '#f7eacc', amber = '#c89449'
  const n = x => Math.round(x * 10) / 10
  const group = (transform, children) => `<g transform="${transform}">${children}</g>`
  const at = (x, y, shapes) => group(`translate(${n(x)} ${n(y)})`, shapes)
  const shape = (d, fill = sand, w = 2, stroke = ink) =>
    `<path d="${d}" fill="${fill}" stroke="${stroke}" stroke-width="${w}"/>`
  const line = (d, w = 1, color = ink) => shape(d, 'none', w, color)
  const fill = (d, color = ink) => shape(d, color, 0, 'none')
  const dot = (x, y, r, color = ink, w = 0, stroke = ink) =>
    `<circle cx="${n(x)}" cy="${n(y)}" r="${n(r)}" fill="${color}" stroke="${stroke}" stroke-width="${w}"/>`
  const many = (count, make) => Array.from({ length: count }, (_, i) => make(i)).join('')
  const rotate = (count, shapes) => many(count, i => group('rotate(' + n(i * 360 / count) + ')', shapes))
  const bolts = (x, y, count, dx = 10, dy = 0) => many(count, i =>
    dot(x + dx * i, y + dy * i, 1) + dot(x + dx * i - .3, y + dy * i - .6, .6, light))

  // Intersect parallel pen strokes with a polygon. Independent SVG fragments
  // can then share the page without colliding clip paths or repeating textures.
  function hatch(points, gap = 3, slope = -.55, w = .9, color = ink) {
    const vertices = points.map(([x, y]) => [x - slope * y, y])
    const offsets = vertices.map(([x]) => x)
    let marks = ''
    for (let t = Math.min(...offsets) + .6; t <= Math.max(...offsets); t += gap) {
      const ys = []
      for (let i = 0; i < vertices.length; i++) {
        const [a, b] = vertices[i], [c, d] = vertices[(i + 1) % vertices.length]
        if ((a <= t && t < c) || (c <= t && t < a)) ys.push(b + (d - b) * (t - a) / (c - a))
      }
      ys.sort((a, b) => a - b)
      for (let j = 0; j + 1 < ys.length; j += 2) {
        const u = ys[j], v = ys[j + 1]
        marks += `M${n(t + u * slope)} ${n(u)}L${n(t + v * slope)} ${n(v)}`
      }
    }
    return line(marks, w, color)
  }

  function ground(left, right, base = 137) {
    // Fixed seed keeps plates stable through UI updates.
    let seed = 3921
    const random = () => ((seed = seed * 16807 % 2147483647) / 2147483647)
    const width = right - left
    let marks = ''
    for (let i = 0; i < 154; i++) {
      const x = n(left - 13 + random() * (width + 16)), y = n(base - 6 + random() * 10)
      marks += `M${x} ${y}l${n(2 + random() * 28)} ${n(-random())}`
    }
    const crest = line('M1 115h23l7-2 26-1 6-4 18 4 40-2 9-2 37 6 37-5 36 1 53-8 27 3 16-3 7-3 12 2 6-1 25 9 30 2M315 113l23-2 10-5 10 1 6-2 18 6 18 1M9 119h29l43-3m247-1 42-2m12 5 17-1', 1, mid)
    const shadow = line(marks, 1.2)
    marks = ''
    for (let i = 0; i < 116; i++) {
      const x = n(random() * 399), y = n(119 + random() * 34)
      marks += `M${x} ${y}l${n(.4 + random() ** 3 * 17)} ${n(-random())}`
    }
    const rocks = many(17, () => {
      const x = 3 + random() * 390, y = 128 + random() * 20
      return group(`translate(${n(x)} ${n(y)}) scale(${n(random() * .6 + .35)})`,
        shape('M0 0l2-4 5-1 4 4 6 1Z', sand, 1.3) + fill('M0 0l3-4 3 4Z'))
    })
    const scrub = fill('M-11 0h7l-4-3-7-2 9 1-4-5 5 3-2-7 4 7 2-2-2-8 4 5 2-1-2 9 6-11-1 8 6-2-6 6 9-2-7 4h8l-19 2Z')
    return crest + line(marks, 1) + rocks + at(23, 131, scrub) + at(380, 134, scrub) +
      group('translate(397 136) scale(.6)', scrub) + shadow
  }

  // Small fittings shared between the side elevations.
  const roll = (x, y, colour = olive) => at(x, y,
    shape('M-21 5q-8 0-7-6t8-6l44 1q6 1 6 6t-7 6Z', colour, 1.6) +
    line('M-21 0h35m4-3h7M-14-7V6M14-6V6', 1.5) +
    line('M-23-4h7m8 0h16', 1.3, light))
  const can = (x, y, colour = rust) => at(x,y,
    shape('M0 0h15v19H0Zm3-3h10v3H3Z', colour, 1.5) +
    line('M2 2l11 14M2 16 13 2', 1.5) + line('M2 2h9', 1.1, light))
  function tube(x, y, length, size, angle) {
    return group(`translate(${x} ${y}) rotate(${angle}) scale(${length / 100} ${size / 10})`,
      shape('M0-7h23l5 2h72V5H28l-5 2H0Z', sand, 1.8) +
      fill('M0 0h99v4H28l-6 2H0Z', mid) +
      line('M12-6V6M25-5V5M94-5V5M99-5V5', 1.7) + line('M29-3h63', 1.4, light))
  }
  function roadWheels(number, radius, spacing, paired) {
    const wheel = dot(0,0,15.5,deep,1.5) + dot(0,0,13,mid,1.2,light) +
      rotate(8,dot(0,9.4,1.9)) + dot(0,0,6.5,sand,1.5) + dot(0,0,3)
    const wheels = many(number,i => {
      const x = 183 + (i - (number-1) / 2) * spacing
      return group(`translate(${x} ${130-radius}) scale(${radius/16})`, wheel)
    })
    if (!paired) return wheels
    return wheels + many(number/2, i => at(183 + (2*i - number/2 + 1)*spacing,130-radius,
      shape(`M${-spacing/2} 0l-3-3 10-16v-8h${spacing-14}v8l10 16-3 3-3-2-8-12h${spacing-22}l-8 12Z`, sand, 1.4) +
      dot(0,-16,5,mid,1.4) + dot(0,-16,2)))
  }
  function armor(id) {
    const wheel = dot(0, 0, 14, deep, 1) + dot(0, 0, 11.3, mid, 1, light) +
      rotate(6, dot(0, 7.5, 2.2)) + dot(0, 0, 4.8, light, 1.5) + dot(0, 0, 2.4)
    const bogie = at(-15, 0, wheel) + at(15, 0, wheel) +
      shape('M-17 1l7-17v-9h20v9l7 17h-5L4-9h-8L-12 1Z', mid, 1.4) +
      shape('M-13-20h26v6h-26Z', sand, 1) + bolts(-9, -17, 4, 6) +
      dot(0, -8, 4, sand, 1.4) + dot(0, -8, 1.8)
    const sprocket = dot(0, 0, 16, ink, 1) + rotate(12, fill('M-2-15h4v-3h-4Z')) +
      dot(0, 0, 14, sand, 1) + rotate(8, dot(0, 10, 2.7)) + dot(0, 0, 6, mid, 2) + dot(0, 0, 3.2)
    const rollers = id === 'X1' ? [126,183,240] : id === 'X2' ? [107,158,210,261] : []
    const wheels = id === 'B1' ? roadWheels(5,21,43,false) :
      id === 'B3' ? roadWheels(4,19,47,true) :
      id === 'X3' || id === 'X2' ? roadWheels(8,11.8,25,true) :
      id === 'X1' ? roadWheels(6,15.8,33,false) :
      many(3, i => at(115 + i * 67, 116, bogie))
    const tracks = shape('M72 78H293Q319 78 319 99L315 109 290 132 278 136H91L77 132 50 107Q44 78 72 78Z', deep, 2.8) +
      line('M72 81H293Q316 81 316 99L312 108 288 129 277 133H91L79 129 53 106Q47 81 72 81Z', 2.6, mid) +
      many(32, i => at(91 + i * 6, 131, line('M0 0l1 5', 2))) +
      many(6, i => at(54 + i * 4.7, 107 + i * 4.2, line('M-2 1l5-4', 2)) +
        at(313 - i * 4.6, 107 + i * 4.2, line('M-1-3l4 4', 2))) +
      at(70, 99, sprocket) + at(296, 99, sprocket) +
      rollers.map(x => dot(x,94,6,mid,1.4) + dot(x,94,3)).join('') +
      wheels

    if (id === 'B1') {
      // Low cruiser with raked turret stowage and exposed suspension.
      const lower = shape('M42 88l13-24 93-3 103-3 42 16 31 8 5 7-18-4H55l-10 8Z', sand, 2.3) +
        fill('M68 65l62-1-25 17H60Zm117-2 56-3 33 22h-56Z', slate) +
        fill('M130 65h30l20 16h-70Zm112-2 28 4 34 14h-33Z', olive) +
        hatch([[53,72],[71,67],[154,79],[265,77],[318,84],[48,84]], 3.1) +
        line('M50 83h261M247 62l15 7m-15 6h41M72 64v18m40-20v20m38-18v19m39-18v18m38-19v18', 1.7) +
        bolts(65,79,22,10) + line('M51 85h255', 1.7, light) +
        can(52,60,slate) + roll(93,59) +
        shape('M250 63l6-13h26l8 20Z', mid) + line('M258 54h19m11 5h16', 2.8) +
        dot(301,76,4,light,2)
      const upper = tube(218,42,165,7,-6) + line('M128 52 115 6M139 48l-4-30',1.3) +
        shape('M115 7l-28 4 31 5Z',rust,1.2) + line('M114 9l-10 2',1.1,ivory) +
        shape('M130 37V26h55v9m8-1v-9h17v12',mid) +
        shape('M105 50l33-19h61l30 11 8 11-12 10H125Z',sand,2.4) +
        fill('M110 50l31-16h16l-22 16 11 11h-19Z',slate) +
        fill('M177 33h20l26 10-8 13-9 5h-20l9-9Z',olive) +
        hatch([[109,50],[229,50],[223,62],[126,62]],3) +
        line('M107 50h118M143 35h43m23 3-4 11M149 45h20',1.6) +
        line('M132 53h65m-70-12 16-8h43',1.7,ivory) +
        shape('M220 37h14l9 8v8l-16 3Z',mid) + bolts(132,57,10,9) +
        shape('M93 40h35v15H93Z',slate,1.5) + line('M95 44h31M103 40v14m15-14v14',1.4) +
        fill('M175 37h6v11h-6Z',rust) + fill('M181 37h6v11h-6Z',ivory)
      return ground(55,310) + tracks + lower + upper
    }

    if (id === 'X3') {
      // Riveted Italian hull, paired leaf springs and an offset machine-gun mount.
      const springs = many(2, i => at(133+100*i,95,
        shape('M-44 1Q0 15 44 1l-4 7Q0 25-41 8Z', mid) +
        line('M-31 7q31 12 62 0',1.6) +
        shape('M-9-6H9v22H-9Z',sand) + dot(0,9,4,mid,1.5)))
      const hull = shape('M46 86l15-22 66-5 10-20h113l13 20 49 20 8 10H47Z',sand,2.3) +
        fill('M133 51l36-9 17 3-17 14-19 5-12 17h-35Zm74-9 16 1-6 13 17-3 4 19-21 5-26-3Z',olive) +
        hatch([[53,77],[139,64],[211,74],[274,67],[310,81],[56,85]],3.2) +
        line('M130 57h130M74 65l57-6m13-20-15 44m113-44 8 45M51 83h262M186 42v39',1.7) +
        bolts(144,46,11,9) + bolts(138,61,14,9) + bolts(119,78,18,9) +
        shape('M150 52h29v25h-29Z',mid,1.7) + line('M155 56h20m-18 6h7m7 4v7',2) +
        shape('M53 66h58v13H53Z',rust) + line('M63 65v15m36-15v15m-43-8H43',2) +
        roll(94,56) + dot(279,69,5,light,1.8) +
        shape('M247 44h18l8 10-1 8h-19Z',mid) + line('M268 51h35m-35 6h32',3)
      const upper = tube(239,28,105,8,-4) +
        shape('M179 15v-7h44v8Zm-16 25V25q0-12 16-12h43l19 5 9 15-4 10h-77Z',sand,2.3) +
        fill('M166 25l20-10 9 1-8 12 23 2 14 10h-56Z',olive) +
        line('M170 18h52l15 4m-71 14h69m-52-17v16m33-16v16M195 24h11',1.5) +
        bolts(171,22,6,10) + bolts(172,32,7,9) + shape('M231 19h18l7 9-3 8h-20Z',mid,1.6) +
        fill('M203 26h11v8h-11Z',ivory) + fill('M209 26h5v8h-5Z',rust)
      return ground(96,303) + group('translate(54 0) scale(.83 1)',tracks + springs + hull + upper)
    }

    if (id === 'B2' || id === 'B3') return americanProfile(id,tracks)

    const hull = shape('M54 88l-2-23 5-11 50 3h37l84-3h34l43 29 10 2 6 7H49Z', sand, 2.5) +
      fill('M54 84l11-24 53-1 15 2-16 6 9 8-32 3 102 3 18 5 91-1 12 6H49Z', mid) +
      hatch([[56,61],[143,62],[104,70],[138,85],[50,85]], 3) +
      hatch([[112,78],[201,78],[261,85],[151,86]], 3.2, -.55, .8) +
      line('M54 62h213l32 22M112 63v20M249 64l21 21M136 64h73M251 60l9-6 12 8 7 1', 1.8) +
      line('M68 64h40m11-1h28m47 1h48l3 2M57 87h218m5 0h27', 2, light) +
      bolts(122, 67, 12, 10) + bolts(254, 66, 5, 3.4, 4) +
      shape('M47 87l8-3h252l10 3 4 6-13-4H54l-12 5Z', mid, 1.7) +
      fill('M55 90h258l7 6-17-4H63l-21 5 1-4Z', deep) +
      shape('M43 63h19v20H43Zm3-5h13v5H46Z', mid, 1.5) +
      line('M45 65l15 16m0-16L45 81M66 61v21h38V61M85 62v20', 1.5) +
      shape('M114 69h73l13-3 12 3v6l-12 2-13-5h-73Z', mid, 1.5) +
      line('M125 68v6m40-6v6m29-3 13 1', 2.3) +
      dot(281, 70, 4.5, sand, 2) + dot(280, 71, 2) +
      shape('M266 80l10-5 12 2 7 7h-23Z', mid, 1.7)

    const cannon = group('rotate(-3 229 41)',
      shape('M230 34h33l4 3h108v9H267l-4 2h-33Z', light, 2) +
      fill('M238 42h139v4H266l-3 2h-25Z', mid) +
      line('M242 45h20l5-2h106M259 35v11m7-9v8m94-8v8', 1.4) +
      shape('M363 36h15v11h-15Z', mid, 1.5) + line('M366 38h10', 1.6, light) +
      fill('M375 36h4v11h-4Z'))
    const turret = line('M117 36 96 3M125 31 113 9', 1.2) +
      shape('M132 28v-9h7v-5h31v5h7v9Zm52 1v-8h19v8Zm-69 13-3-14h7l4 14Z', mid, 1.8) +
      line('M138 19h35M143 22h19m-14-8v-3h13v3', 2.4) +
      shape('M132 24h70l17 5 12 9v17l-11 5h-88l-21-10v-9Z', sand, 2.4) +
      fill('M114 41l17-15 14-1-13 8-2 9 29 8 53-2 8 10h-86l-21-9Z', mid) +
      hatch([[112,41],[141,31],[134,42],[156,53],[212,53],[218,59],[137,59],[112,48]], 2.8) +
      line('M133 28h66l16 4m-59 18h36', 1.8, light) +
      shape('M207 32l13-4h13l10 9v14l-9 6h-14l-7-3Z', mid, 2) +
      shape('M224 30l9 2 6 7v9l-8 6h-5Z', sand, 1.5) +
      line('M210 34l5 18m4-21 2 22', 2) +
      shape('M106 36h32v15h-32Z', mid, 1.8) +
      line('M107 41h30m-23-6v17m15-17v17M146 39h11v6h-11Z', 1.7) +
      bolts(144, 54, 7, 9) +
      shape('M165 46V35q0-6 5-6h16q5 0 5 6v11q0 3-4 3h-18q-4 0-4-3Z', sand, 1.2) +
      line('M163 34h5m-5 9h5m15-5v3m-11-8h11', 2.5) +
      line('M134 60h90', 3.5)
    if (id === 'X2') {
      const stowage = shape('M69 33h52v22H72Z',mid) + line('M70 38h47M78 34v22m32-22v22',1.7) +
        roll(92,28,slate) + can(66,64) + can(83,64,olive) +
        shape('M148 31h30v19h-30Z',sand,1.6) + line('M162 32v17m-10-13h7m6 0h8',1.7) +
        many(7,i=>at(196+7*i,68,shape('M0 0h6v13H0Z',mid,1.2) + line('M1 3h4m-4 6h4',1.4))) +
        shape('M215 35h16l10 9v12h-25Z',mid) + bolts(220,40,3,5)
      return ground(74,335) + group('translate(21 0) scale(1.04 1)', tracks + hull +
        tube(225,42,94,15,-3) + group('translate(-17 0) scale(1.06 1)',turret) + stowage)
    }
    const cargo = id === 'X1' ? roll(78,49,olive) + can(67,64,slate) + can(85,64,mid) +
      shape('M116 39h14v9h-14Z',rust,1.2) + line('M122 40v7',2.1,ivory) +
      dot(238,74,11,ink) + dot(238,74,8,sand) + at(238,74,rotate(6,dot(0,5.6,1.5))+dot(0,0,2)) : ''
    return ground(63, 302) + tracks + hull + cannon + turret + cargo
  }

  function americanProfile(id,tracks) {
    const grant = id === 'B2'
    const hull = shape(grant ? 'M45 86l16-29 44-7 17-20h118l26 12 39 36 14 11H43Z' :
      'M45 86l6-25 49-4 22-17h125l8 16 54 23 11 11H42Z', sand, 2.4) +
      fill(grant ? 'M72 58l36-7 15-16h36l-17 9-20 25-27 14H61Zm130-26 45 7 18 21-24 18-51-6 24-21Z' :
        'M63 66l33-4 29-19h56l-26 10-27 29H78Zm155-21h27l10 19 29 12-50 6Z', slate) +
      hatch([[51,78],[90,64],[156,72],[198,65],[232,75],[284,74],[304,86],[46,86]],3) +
      line('M45 84h267M72 65l41-5 17-17M115 62v22M199 41l5 44M235 42l8 40M55 89h255',1.8) +
      line('M52 86h253M134 42h67',1.6,light) +
      bolts(129,46,12,9) + bolts(212,48,5,1,7) + bolts(122,79,19,9) +
      roll(83,53,olive) + can(52,65,mid) + can(69,65,olive) + can(86,65,slate) +
      shape('M135 76V55l5-5h35l6 5v22Z',sand,1.7) +
      line('M142 58h17v5h-17Zm30-1v7m-36 5h7m-7 4h7',1.8) + bolts(148,73,4,8) +
      shape('M249 70l27-9 19 12 7 11h-51Z',mid,1.6) + dot(289,70,5,ivory,1.9)
    if (grant) {
      const lowerGun = tube(262,51,123,12,-4) +
        shape('M227 42l19-8 18 6 13 9v14l-11 10h-26Z',mid,2.2) +
        shape('M249 42q16-6 20 8v12q-9 9-17 4Z',sand,1.7) +
        hatch([[230,43],[244,44],[248,70],[241,71]],3) +
        bolts(254,44,3,1,8) + line('M255 69h11',1.5,light)
      const upper = tube(205,22,101,5,-3) + line('M133 26 119 3',1.3) +
        shape('M125 32v-7q0-15 21-15h52q17 0 20 15l-3 9H135Z',sand,2.3) +
        shape('M148 9V5h31v5Zm56 10 12-3 10 5v8l-15 5Z',mid,1.7) +
        fill('M127 23q2-11 23-11l20 1-14 4 15 11 30 4h-66Z',slate) +
        hatch([[127,24],[181,27],[205,32],[132,32]],2.6) +
        line('M144 14h47m-52 4h12v4h-12Zm58-2v5',1.5) + bolts(145,28,8,7) +
        fill('M174 16h15v10h-15Z',ivory) + fill('M179 16h5v10h-5Z',rust)
      return ground(60,310) + tracks + hull + lowerGun + upper
    }
    const upper = tube(226,31,155,7,-6) +
      line('M122 42 109 4M157 11h-41m5-2h-14m66 7V9h-27v7',2) +
      shape('M133 43V20l13-6h63l19 9v20Z',sand,2.4) +
      shape('M143 14V7h40v8Zm72 8h15l11 9v7l-18 4Z',mid,1.8) +
      fill('M136 22l43-5 13 4-13 7 14 13h-57Z',olive) +
      hatch([[135,31],[220,37],[223,42],[135,42]],2.7) +
      bolts(142,20,9,8) + bolts(141,38,10,8) +
      line('M142 25h17v6h-17Zm30-7v21m22-14h10m-54-15h15M233 54h50',2.1) +
      shape('M106 25h23v20h-23Z',mid,1.6) + line('M113 26v18m9-17v16',1.6) +
      fill('M176 23h14v10h-14Z',ivory) + fill('M181 23h4v10h-4Z',rust) +
      dot(115,69,14,deep) + dot(115,69,9,mid) + at(115,69,rotate(6,dot(0,6,1.9)))
    return ground(86,304) + group('translate(37 0) scale(.89 1)',tracks + hull + upper)
  }

  function tire(x, y, r, spoked = false) {
    const hub = spoked ?
      dot(0, 0, 16, deep) + rotate(10, shape('M-1-17H1L2-6h-4Z', mid, .7)) :
      dot(0, 0, 15, mid, 1.5) + rotate(6, dot(0, 11.8, 2.1))
    return group(`translate(${x} ${y}) scale(${r / 25})`,
      dot(0, 0, 24.7, deep, 1) + rotate(32, line('M0-25l1 3', 1, mid)) +
      dot(0, 0, 18.5, sand, 1.4) + hub +
      dot(0, 0, 8.7, mid, 1.3) + rotate(8, dot(0, 6.8, 1.1)) +
      dot(0, 0, 4.2, sand, 1) + dot(0, 0, 2.6, mid))
  }

  function motor(id) {
    const lorry = id === 'B4'
    const chassis = shape(lorry ? 'M45 80h283v30H196l-9 6H82l-16-8H52Z' : 'M45 80h298v30H196l-9 6H82l-16-8H52Z', deep) +
      line('M55 98h273M57 102h26m87 0h40m46 6h38', 1, mid) +
      shape('M76 99l-6 26h-5l2-26Zm108 0 4 26h6l-2-26Z', mid, 1.4) +
      shape('M196 102h29v18h-29Z', mid, 1.4) + line('M201 102v18m18-18v18', 2) +
      shape('M232 97h43v20h-43Z', mid, 1.5) + line('M232 101h42m-33 0v16m25-16v16', 2) +
      hatch([[233,109],[273,114],[273,117],[233,117]], 2) +
      (lorry ? shape('M147 100h36v23h-36Z',mid,1.6) + line('M149 105h32m-24-4v21m17-21v21',1.4) +
        tire(113,110,27) + tire(285,110,27) :
        tire(104,113,24) + tire(157,113,24) + tire(312,113,24))
    const folds = many(4, i => at(49 + i * 42, 0, group(i % 2 ? 'translate(40) scale(-1 1)' : 'translate(0)',
      fill('M3 21l-1 42 7-10-3 11h22l-13-4 13-3-18 2 23-14L8 55l6-8-9 5 2-14Z', mid) +
      line('M2 23l1 28-1 12m4-41L5 46m2 12 16-7M7 63l24-3M4 26l16 7-7-6m20 29 5 6m-3-19 3 7', 1) +
      hatch([[4,49],[15,44],[7,54],[4,55]], 2) +
      line('M12 35l19 3m-2 3-15 5', 1.7, light))))
    const bed = shape('M45 67l2-13-1-24 6-10 41 2 41-2 42 2 39-3 6 10-1 15 3 22Z', sand, 2.3) +
      folds + line('M54 24l39 1 39-2 47 2 34-3', 1.4, light) +
      shape('M42 65h183v29H42Z', mid, 2.2) +
      shape('M43 66h181v18H43Z', sand, 1.2) +
      line('M44 72h179M44 79h179M44 89h179M43 91h181', 1.6) +
      hatch([[44,81],[224,81],[224,89],[44,89]], 3) +
      many(7, i => at(46 + i * 29, 0,
        shape('M0 64h5v28H0Z', mid, 1.4) + bolts(2.5, 68, 3, 0, 9))) +
      line('M43 95v8m3-8v8M213 29l-1 34M51 24l-2 34', 2)
    const cab = shape('M225 98l1-57 8-11h40l16 29 47 2 4 24 5 12h-15q-20-25-41 0Z', sand, 2.2) +
      shape('M225 39l6-12h47l4 6h-46l-5 6Z', mid, 2) +
      shape('M237 37h35l12 22h-47Z', deep, 2.5) +
      fill('M241 40h22l-17 14h-5Zm25 0h4l-17 16h-3Zm-2 16 9-9 4 9Z', mid) +
      line('M266 37v21M239 39h30', 1.3, light) +
      line('M233 37v56h49V63h-48M288 61l-4 25M291 64h40', 1.7) +
      shape('M228 92h58v6h-58Zm116 1h17v9h-23Z', mid, 1.8) +
      hatch([[235,68],[246,81],[280,88],[280,92],[234,92]], 3) +
      line('M238 67h9M278 52l15-14v8m2-9v10M337 66l5 20M332 68v12', 2.5) +
      many(10, i => line(`M${293 + i * 3.2} 68l-1 10`, 1.6)) +
      bolts(239, 88, 5, 9) + bolts(289, 62, 7, 7) +
      shape('M280 109q1-30 31-30t33 28h-6q-3-22-26-22t-26 24Z', mid, 2) +
      shape('M339 76l8-4h5v11h-5Z', mid, 2) +
      line('M301 82h19M241 65h31', 1.5, light)
    if (lorry) {
      const flat = shape('M226 97V32l10-7h82l13 23 3 45-13 3q-37-48-67 1Z', sand,2.4) +
        shape('M229 28l9-6h83l3 6Z',slate,1.8) +
        shape('M243 34h68l12 21h-80Z',deep,1.9) +
        fill('M246 37h24l-15 15h-9Zm30 0h6l-17 15h-5Zm14 14 12-14h7l9 14Z',slate) +
        line('M284 34v21m7-21v21',2.5,sand) + line('M240 32v60m48-59v34m-44-5h10M312 43l19-8m3-2v9',2) +
        shape('M217 97h41q26-41 55 1h29v-8h-21q-32-46-72 0h-32Z',mid) +
        shape('M318 92h26v9h-26Z',slate) + line('M323 59v16m5-16v16',2.2) +
        dot(317,72,5,ivory,1.7) + can(226,67) + can(196,74,olive)
      const top = fill('M53 36h157v22H53Z',slate) +
        many(4,i=>at(54+40*i,37,shape('M0 0h34v20H0Z',deep,1.5) + hatch([[1,9],[31,4],[32,18],[1,18]],3.1,-.55,.9,mid))) +
        line('M52 32h160M52 59h162',2,light) + roll(258,17) +
        shape('M246 65h13v11h-13Z',slate,1.3) + line('M249 68h7m-7 4h7',1.7,ivory)
      return ground(62,320) + at(12,0,chassis + bed + flat + top)
    }
    const load = id ? can(196,73,olive) + can(179,73) + roll(252,22,slate) +
      line('M48 61h172M57 65V24m149 40V24',2,olive) + dot(253,77,7,ivory,1.5) + dot(253,77,4,rust) : ''
    return ground(71, 339) + chassis + bed + cab + load
  }

  function guns(id) {
    const trail = shape('M48 120l119-57 37-4v31l-53 8-91 32H33v-10Z', mid, 2.2) +
      hatch([[49,121],[144,79],[130,94],[59,124]], 3.3) +
      shape('M56 123l100-46 67-6v21l-71 14-87 27H48Z', sand, 2) +
      fill('M68 129l84-32 66-15v9l-66 15-84 26Z', mid) +
      line('M68 125l86-35 40-6m-121 46 84-28 28-6M98 101l9 17m19-31 10 22m3-23 9 21', 2) +
      bolts(76,126,12,6,-2.2) +
      shape('M33 115h23l16 19H46Zm19 10h14l13 12H58Z', mid, 2.2) +
      shape('M46 121H31q-7 4 0 7h21Z', sand, 1.6) + dot(33,124,2.2)
    const barrel = group(id === 'B7' ? 'translate(212 61) rotate(-9) scale(.93 .79)' : 'translate(212 61) rotate(-18)',
      shape('M-70-10h63v27h-71V-5Z', mid, 2) +
      shape('M-25-11H75l77 3v16L84 9H-25Z', sand, 2.2) +
      fill('M-24 1h175v6L73 9h-97Z', mid) +
      line('M-18 5h164M-22-6H55l76 1', 1) +
      line('M-9-8h81l60 3', 1.5, light) +
      shape('M-56 10H84v10H-59Z', sand, 2) +
      shape('M-58 17H63v8H-58Z', mid, 1.8) +
      shape('M-72-10h32v23h-32Zm43-3h9v37h-9Zm84 1h8v32h-8Zm87 1h18v21h-18Z', mid, 1.8) +
      hatch([[-71,0],[-40,-4],[-40,12],[-71,12]], 2.7) +
      line('M147-7v13m7-13V6m5-14V9M27-9V6M68 9v11m8-11v11M-75 1h8l3-5h16M-47-9v11m-6 0v13', 2.4) +
      bolts(-65, 7, 4, 6))
    const shield = shape('M196 12h21l31 68-4 20-15 2-10-28-9-18Z', sand, 2.4) +
      hatch([[201,14],[215,14],[237,75],[219,75]], 3.4) +
      line('M210 14l14 38 19 29-3 14M203 22h17M214 59h23', 1.7) +
      bolts(213, 17, 6, 4, 9) +
      shape('M169 85l12-25 21-10 14 5 15 34h-32Z', mid, 2) +
      shape('M156 92l2-15 41-13 6 13-30 17Z', sand, 1.8) +
      line('M161 80l37-12m-36 19 23-8', 1.8) + dot(195, 61, 7, sand, 2) + dot(195, 61, 3) +
      dot(164, 64, 10, 'none', 2) + at(164, 64, rotate(4, line('M0 0v-10', 2)))
    if (id === 'B7') {
      const platform = shape('M110 133h194l19 6H97Z',mid) + line('M130 133l72-21 80 21',4) +
        many(8,i=>at(130+20*i,134,line('M0 0v4',1.6)))
      const kit = shape('M177 46l-6-27h34l14 36Z',slate) + bolts(177,24,4,7) +
        hatch([[174,28],[203,32],[208,48],[179,44]],3) +
        shape('M58 95h47v25H58Z',olive) + line('M60 101h41M68 94v26m27-26v26',2) +
        roll(82,88,rust) + can(331,117)
      return ground(41,309) + platform + tire(242,98,32) + trail + barrel + shield + kit + tire(205,100,34)
    }
    const kit = id ? roll(96,98) + can(302,114) + can(319,114,olive) + bolts(317,120,3,6) : ''
    return ground(41, 278) + tire(243, 96, 35, true) + trail + barrel + shield + kit + tire(205,100,38,true)
  }

  function infantry(id) {
    function fieldGear(rear) {
      if (!id) return ''
      const scarf = (colour) => shape('M1 19l14 5-1 7-9-3-5 2-15-5 11 1-9-8Z',colour,1.4) +
        line('M1 23l12 4',1.2,light)
      const helmet = shape('M-3 10q2-12 16-10 12 1 13 14l-12-1-5 4-12-1Z',olive,1.5) +
        hatch([[-1,15],[0,5],[10,1],[8,11],[15,10],[10,15]],2.5) +
        line('M4 3q9-4 16 2',1.2,ivory) + dot(13,7,1.2)
      const bottle = at(-19,53,shape('M-4 1h5v3l4 2-1 9H-7l-1-10 4-1Z',slate,1.3) +
        line('M-6 7l8 4m-4-7v10',1.4,ink))
      if (id === 'X5') return helmet + bottle +
        group('translate(-20 20) rotate(12) scale(.66 .82)',roll(0,0,mid)) +
        line('M-27 33l-2 11m5-10-2 9m4-8-1 7',2,rust) + scarf(amber)
      if (id === 'X6') return helmet + scarf(slate) +
        shape('M-29 27l14 3-4 24-16-5Z', olive, 1.5) + line('M-29 32l12 3m-13 1 11 3m-12 1 11 3m-12 1 11 3',1.5,light) +
        (rear ? can(-39,38,mid) :
          group('translate(31 46) rotate(-22)',
            shape('M-4-6h34v8H-4Zm2-7h20v7H-2Z',deep,1.6) +
            line('M31 0 20 17M33 0l-7 16M51-2h18',2.7) +
            line('M1-10h15M10-2h17',1.1,light)))
      if (id === 'B5') return bottle +
        shape('M-6 9q5 0 6-4Q5-3 16 1l8 9 7 4-1 2-36-5Z',mid,1.6) +
        hatch([[0,8],[4,3],[12,2],[19,10]],2.7) +
        line('M-4 9l31 4',1.1,light) +
        shape('M-8 30l8-3 1 4-8 3Z',rust,1) +
        (rear ? shape('M7 74l11-5 9 14-15 4Z',sand,1.7) :
          shape('M2 73l13-5 12 12-15 7Z',sand,1.7)) +
        line('M-3 37l-3 5 8 6',2,ivory)
      return shape('M-3 7l1-8 26 3-1 10 7 3-27-3-6 12-10-5Z',ivory,1.5) +
        line('M-1 7l24 3 6 5-24-4M-3 9l-3 9',1.6) +
        fill('M10 10l15 1 3 4-14-2Z') + scarf(olive) + bottle +
        (rear ? shape('M-37 23l13 2-4 24-12-4Z',slate) + line('M-33 23l-5-26',1.4) :
          line('M-8 33l6-2m-5 5 5-2',1.9,rust))
    }
    function march(rear) {
      const legs = rear ?
        shape('M-12 60l16 4-8 21-10 8-13 18-9-2 9-21 10-9Zm16 3 9-2 14 22 2 7-4 27-10 1-1-24L1 82l-6-7Z', mid, 1.9) +
        fill('M-8 68l9 1-11 17-10 5-12 16-3-1 11-18 8-6ZM6 71l7 7 8 13 1 23-5 2-2-24-15-9Z') +
        line('M-31 96l9 5m-12 0 9 5m41-7 12 2m-12 3 11 2M-23 89l6 1m34-2 6 3', 1.5) +
        shape('M-37 104l10 5-2 5 2 6-4 1-12-10Zm53 7h10l1 6q14 4 10 7H15Z', deep, 1.8) :
        shape('M-17 62l17 2-10 23-6 4-24 20-6-7 18-20 4-7Z', mid, 2) +
        fill('M-12 74l8-5-9 19-11 5-15 16-4-5 16-17Z') +
        line('M-40 98l7 7m-3-11 6 7', 1.3, light) +
        shape('M-41 98l6 8-5 6 1 8-4 1-8-14Z', deep, 1.7) +
        shape('M-8 59l17 1 17 20-1 6 9 27-10 4-12-26-21-15Z', sand, 2) +
        fill('M-7 69l16 8 6 10 12 27-3 1-13-25-20-15Z') +
        hatch([[-7,66],[15,75],[17,86],[27,99],[23,105],[10,82],[-8,75]], 2.7) +
        line('M11 83l11-1-5 5m0 8 11-4m-9 9 11-4m-8 9 10-4m-8 8 9-4', 1.3) +
        shape('M24 110l9-3 4 9q15 2 12 6l-22 2Z', deep, 1.7) +
        line('M32 115l3-1m-2 4 4-1m-8 5 14-2m-89-12 4-4', 1, sand)
      const pack = shape('M-10 28l-19-3-6 22 4 5 21 3Z', mid, 1.9) +
        shape('M-24 16l19 4-1 11-23-4q-6-9 5-11Z', sand, 1.7) +
        line('M-26 21l19 4m-12-8-3 10m10-8-2 11m-16 3 19 4m-13-7-4 21m-4-7 14 3', 1.3) +
        hatch([[-31,34],[-12,38],[-21,52],[-34,47]], 3) +
        shape('M-30 51h13l-1 14-8 3-7-5Z', mid, 1.6) +
        line('M-25 52v14m-6-7 13 1', 1.4)
      const jacket = shape('M4 19l14 6 3 16-8 15 1 11-22 2-17-6 8-30 8-9Z', sand, 1.8) +
        fill('M-13 30l12 14 15 4-7 7-22-4-4 10 9 6-14-5Z', mid) +
        hatch([[-15,32],[16,45],[8,66],[-20,61]], 3) +
        line('M-10 24l9 4 10 29m-24-29-2 8m4 7 8-3m-17 15 32 6m-30-11 33 5', 2) +
        shape('M-19 50l34 5v6l-35-6Z', mid, 1.5) +
        shape('M-19 49l9 2-2 12-10-2Zm11 2 8 1-1 11-9-1Z', sand, 1.3) +
        line('M-19 53l7 1m6 1 5 1M4 53l-1 7m5-6-1 6', 1.7)
      const head = shape('M6 9l15-1 1 6 4 4-3 1-1 6-7-1-3 5-12-6Z', sand, 1.6) +
        fill('M6 10l13 1-4 4-4-1 3 6 7 4-6-1-4 4-9-5Z', mid) +
        line('M16 15l5-1m-2 7 3 1m-11-9 5 10M4 19l8 7', 1.2) +
        shape('M-1 9q3-12 15-8 8 1 10 11l5 3-33-4Z', sand, 1.9) +
        hatch([[1,9],[6,3],[13,2],[7,8],[21,13],[0,11]], 2.4) +
        line('M1 8l22 3m-25 0 29 4M1 22l10 6 3-2', 1.6)
      const rifle = group(rear ? 'translate(29 42) rotate(-36)' : 'translate(31 46) rotate(-22)',
        line('M-35 2Q14 25 48 1', 1.5) +
        shape('M-46-3h18l9 2h50v4h-49l-26 5Z', mid, 1.7) +
        fill('M-21-3h81v4H-21Zm37 3h5v5h-5ZM-9 1h8v8h-8Zm64-3v-4h2v4Zm-69-1 2-5 4 5Z', deep) +
        line('M-15 3q4 9 8 0M6-4V3m22-6v6', 1.5) +
        line('M32-2h22', .8, mid))
      const arms = shape('M11 29l17 16 11-5 3 6-14 9-15-11Z', mid, 1.7) +
        rifle +
        shape('M-2 28q-8 0-10 15l10 11 14-1-2-9-9-5 3-5Z', sand, 1.8) +
        hatch([[-9,35],[-6,41],[8,48],[2,53],[-11,45]], 2.8) +
        line('M-8 38l5-3m-4 8 5-3m6 3-4 8', 1.4) +
        shape('M8 46l8-2 4-3 5 1-2 6-13 6Z', sand, 1.5) +
        shape(rear ? 'M36 40l4-6 4-1 2 5-6 6Z' : 'M36 44l5-4h6l1 4-6 4-4 1Z', sand, 1.4) +
        line(rear ? 'M42 35l1 4m-24 6 1 4' : 'M42 41l1 4m-24 0 1 3', 1)
      const kneel = id === 'X6' && rear
      const kneeling = kneel ?
        shape('M-9 63l13-3 24-3 6 6-2 24-10 2-2-19-15 9-9 10-26 1-4-8 17-2Z',sand,2) +
        fill('M-12 68l19 1 17-6-17 14-10 10-24 1-3-4 17-4ZM24 69l6-4-2 20-5 2Z',mid) +
        hatch([[-8,69],[1,70],[20,64],[8,74],[-4,88],[-27,89],[-29,83],[-10,81]],2.7) +
        line('M6 78l-6-3m23-5 7-4m-7 9 10-2m-10 6 9-2m-9 6 9-2M-18 81v8m-6-7v7',1.3) +
        shape('M-28 80l-3 10h-6l-4-15 3-3 4 9Zm50 5h10l2 4 10 2v4H22Z',deep,1.5) +
        line('M25 92h11m-72-8 1 4',1.3,ivory) : ''
      return (kneel ? kneeling : legs) + pack + jacket + head + arms + fieldGear(rear)
    }
    return ground(84, 302) +
      group(id === 'X6' ? 'translate(113 44) scale(.94)' : 'translate(113 17) scale(.94)', march(true)) +
      group('translate(251 6) scale(1.06)', march(false))
  }

  const plates = { armor, motor, guns, infantry }
  // Two principal washes per plate: sunlit paint and its shadow. All fittings
  // and hatch strokes stay independent of the ground and side colours.
  const washes = {
    X1:['#d3a55e','#957341'], X2:['#bf984d','#89774f'], X3:['#ddba77','#a48854'],
    X4:['#d0b471','#997845'], X5:['#c8ae73','#8e825a'], X6:['#a7a369','#787954'],
    X7:['#c6a564','#8c6e40'], B1:['#dbc282','#8f9075'], B2:['#d6bd82','#967d53'],
    B3:['#ceb470','#868361'], B4:['#b6b89a','#7b8376'], B5:['#d0b780','#96874f'],
    B6:['#dec28a','#918564'], B7:['#b6ab79','#847b58']
  }
  const cache = new Map()
  function plate(type, unitId) {
    const draw = Object.hasOwn(plates, type) ? plates[type] : armor
    const id = known(type, unitId) ? unitId : undefined
    const key = id || draw
    if (cache.has(key)) return cache.get(key)
    const image = draw(id)
    const paint = id ? image.replaceAll(sand,washes[id][0]).replaceAll(mid,washes[id][1]).replaceAll(light,ivory) : image
    cache.set(key,
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 416 160" fill="none" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
      paint + '</svg>')
    return cache.get(key)
  }
  // Airborne profiles have a transparent sky and no ground line. Shallow bank
  // exposes the upper wing, with the far wing behind the cockpit glazing.
  function fighter(axis) {
    const coat = axis ? '#d8a45f' : '#c5a26b'
    const shade = axis ? '#786c46' : '#795738'
    const belly = axis ? '#b0b9ab' : '#97b1b5'
    const trim = axis ? '#e4af38' : rust
    const glass = '#7b9695'
    const farWing = shape(axis ? 'M173 69 108 17q-4-4 4-5h43l116 47Z' :
      'M174 62Q91 15 118 8q26-6 87 18l71 34Z',belly,2.2) +
      fill(axis ? 'M116 19l32 1 82 34-48 8Z' : 'M119 17q27-7 85 13l39 21-58 4Z',slate) +
      hatch([[132,24],[160,33],[192,36],[240,55],[174,60]],3.4,.45) +
      line('M131 22l50 33m-34-27 24-2m6 12 23-1',1.3) +
      line('M144 13l10 1 22 9',1.8,ivory)

    const tail = shape(axis ?
      'M49 82 31 31l5-5h22l39 43Z' :
      'M49 82Q8 33 37 19q24-10 41 27l20 22Z',coat,2.3) +
      fill(axis ? 'M35 32l21-3 15 16-13 3-15 9Z' :
        'M36 34q9-18 30 2l15 18-18-2-24 4Z',shade) +
      line(axis ? 'M45 29l20 40M41 42l17-1m6 9 12-1' : 'M39 20q13 21 26 49M36 42l22-1m6 9 12-1',1.4) +
      hatch([[44,55],[70,53],[88,68],[51,75]],3.2) +
      line(axis ? 'M47 28 166 23 170 50' : 'M44 19 166 23 170 50',1.1) + line('M165 22l5 30',2.8)
    const body = shape(axis ?
      'M43 68l140-23 54 5 74 1 28 8 4 25-15 6-6 15h-33l-10-8-82 1-75-12-73-8Z' :
      'M46 68l158-25 43 6 66 1q24 0 30 14v20l-23 8-8 11h-28l-8-7-61 4-92-12-78-10Z',coat,2.6) +
      fill(axis ?
        'M54 68l125-21 47 3-36 8-15 15-35-14-28 14-21-7Z' :
        'M55 68l50-8q29 22 52 5l15-16 37-3 38 6q-31 24-50 17t-44 12l-30-3-18-12-27 9Z',shade) +
      fill(axis ?
        'M226 52l71 1-13 12-19 14-17-9-12 5Z' :
        'M261 52q9 15 31 22t32-20l-14-2Z',shade) +
      fill('M50 72q71 6 122 6l94 1 72-4 2 8-20 7-9 11-21 1-10-8-69 3-74-10-86-10Z',belly) +
      hatch([[109,79],[220,83],[276,80],[336,77],[324,86],[218,97],[155,90]],3) +
      line('M64 75l105 4 64 3 104-6M126 57l4 29M146 54l4 34m16-37 4 39m73-39 5 44m29-42 2 41',1.2) +
      line('M87 63l77-12m85 2h51',2,ivory) +
      bolts(111,79,17,8,.25) + bolts(260,83,9,8,-.3) +
      (axis ? shape('M286 90h35l-7 12h-24Z',slate,1.6) + line('M300 94h17l-4 5h-13Z',1.8) :
        shape('M275 92l57-5q-4 19-24 21l-20-3Z',belly,1.9) +
        shape('M304 95l20-3-4 8-16 4Z',deep,1.5) + line('M286 96l12 7',1.5)) +
      shape('M276 60h40v9h-40Z',deep,1.4) +
      many(6,i=>at(278+6*i,61,shape('M0 0h4l-1 6h-5Z','#9c6943',1.1) + line('M0 1h3',1,ivory))) +
      shape('M321 55l16 5 3 23-18 5Z',axis ? trim : coat,1.8) +
      line('M284 72h34m-29 3h27m11-12 7 1',1.5) +
      shape('M35 66l51-1 21 6-24 2H34L17 70Z',belly,1.8) +
      line('M28 70h54',1.1)
    const paint = axis ?
      shape('M101 60l13-2 4 26-13-2Z',ivory,1.1) +
      many(10,i=>at(133+i*12,66+(i%3)*4,fill('M-4-2l4-2 6 1-2 4-7 1Z',shade))) :
      shape('M110 59l13-2 4 30-13-2Z',belly,1.1) +
      shape('M141 65l15-2 2 13h-16Z',coat,1.1) + bolts(144,67,3,5,-.5)

    const hood = shape(axis ? 'M166 50l13-20h34l18 21Z' :
      'M145 51q20-9 26-17 8-13 31-11 20 1 29 28Z',deep,2.5) +
      fill(axis ? 'M172 47l10-15h29l14 16Z' : 'M160 48q21-25 39-23 18 2 26 23Z',glass) +
      fill('M175 46l8-13h11l-13 13Zm22-1 10-11h4l-10 12Z',ivory) +
      line(axis ? 'M187 31l-1 18m21-19 3 19m-44 0 66 2' : 'M176 32l6 17m23-25 8 25m-57 0 76 2',2.8) +
      line('M174 54h50m-41 0v11l7 4h26l4-14m-30 3h9',1.5)

    const nearWing = shape(axis ?
      'M177 84l-74 57 5 5h53l112-52-5-6-33-6Z' :
      'M176 84q-43 16-74 45-15 23 27 20 74-2 144-57-12-12-46-10Z',coat,2.4) +
      fill(axis ?
        'M111 139l66-52 17-1-12 22 32-7-13 21-43 20Z' :
        'M101 140l46-29q16 7 29-8t42-16q-15 20-4 34l-28 11q-29-15-50 7Z',shade) +
      hatch([[117,135],[173,92],[192,89],[176,104],[144,133]],3.2,.42) +
      line('M123 137l66-49m-45 23 73-2m-87 14h59m-24-28 89-2M163 126l49-33m-72 43 16-10',1.5) +
      line(axis ? 'M161 138l40-17 63-30m-88-4 55-2' : 'M151 144q49-9 100-40m-75-17 55-2',1.8,ivory) +
      bolts(155,118,7,7,-.3) + bolts(187,99,8,7,-.4)

    const propeller = at(348,72,
      '<g opacity=".52">' +
      line('M-2-57Q13-37 9-12M0 59Q-12 50-11 21M10 37l-3 9M-5-28l4-15',1.8,ivory) +
      line('M-5-59Q-17-36-14-16M10 58q11-23 6-38',1.2) + '</g>' +
      group('rotate(9)',fill('M-3-9l-1-29 3-18 4-2 2 14-2 35ZM3 9l1 29-3 18-4 2-2-14 2-35Z',deep) +
        line('M1-53v7M-1 53v-7',3,trim)) +
      shape('M-9-13Q17-11 22 0q-5 11-31 13Z',trim,2.1) +
      hatch([[-7,3],[16,1],[10,6],[-6,11]],2.5) + line('M-5-10l17 5',2,ivory))
    return farWing + tail + body + paint + hood + nearWing + propeller
  }
  function flight(side) {
    const axis = side === 'axis'
    const key = axis ? 'air-axis' : 'air-allies'
    if (!cache.has(key)) cache.set(key,
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 416 160" fill="none" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
      fighter(axis) + '</svg>')
    return cache.get(key)
  }
  globalThis.FieldArt = { icon, plate, flight }
})()

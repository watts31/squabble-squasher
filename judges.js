/* Judge cast — placeholder art, easy to swap later */
window.JUDGES = (() => {
  const J = {
    right:   {name:'Judge I.M. Wright', short:'I.M. Wright', type:'Who\'s right?', blurb:'Facts, "I never said that", who remembered it correctly',
              body:'#f0a24a', shade:'#d98a33', shape:'butternut', wig:'#f4f1ea', eyes:'glasses', mouth:'frown', brows:'stern',
              open:'Court is in session. I.M. Wright presiding.', verdict:w => `The facts are in. ${w} is right.`},
    taste:   {name:'Judge Matt R. O\'Taste', short:'Matt R. O\'Taste', type:'Matter of taste', blurb:'Dinner, movies, paint colors: opinions',
              body:'#3f6b3a', shade:'#2f5229', shape:'acorn', wig:'#f4f1ea', eyes:'smug', mouth:'smile', brows:'relaxed',
              open:'There\'s no wrong answer… but there IS a winner.', verdict:w => `A matter of taste, settled. ${w} takes it.`},
    chores:  {name:'Judge O.R. Derr', short:'O.R. Derr', type:'Who does it?', blurb:'Chores, errands, whose turn it is',
              body:'#5d9b3f', shade:'#467a2e', shape:'zucchini', wig:'#f4f1ea', eyes:'open', mouth:'flat', brows:'angry',
              open:'ORDER! Somebody is doing this chore.', verdict:w => `Assignment issued. ${w} is excused.`},
    idk:     {name:'Judge I.D. Kare', short:'I.D. Kare', type:'Nobody wants to pick', blurb:'"I don\'t care, you pick" standoffs',
              body:'#f3d36b', shade:'#dcb84a', shape:'spaghetti', wig:'#f3d36b', eyes:'sleepy', mouth:'yawn', brows:'none',
              open:'*yawn* …fine. Play a game. Leave me out of it.', verdict:w => `${w} wins. Somebody pick something. Not me.`},
    supreme: {name:'The Supreme Gourd', short:'Supreme Gourd', type:'Appeals court', blurb:'Hears every appeal',
              body:'#f07a1e', shade:'#c95f10', shape:'pumpkin', wig:'#f4f1ea', eyes:'glasses', mouth:'frown', brows:'stern', gold:true,
              open:'The Supreme Gourd will now hear this appeal.', verdict:(w, overturned) => overturned ? `The lower court erred. Overturned in favor of ${w}!` : `The verdict stands. Nice try.`}
  };
  const ink = '#2a2018';
  function head(j) {
    const s = j.shape, c = j.body, d = j.shade;
    if (s === 'butternut') return `<ellipse cx="100" cy="104" rx="46" ry="56" fill="${c}" stroke="${ink}" stroke-width="4"/><path d="M68 72 C80 62 120 62 132 72" fill="none" stroke="${d}" stroke-width="4" stroke-linecap="round"/>`;
    if (s === 'acorn') return `<path d="M54 92 C54 60 146 60 146 92 C146 130 126 158 100 158 C74 158 54 130 54 92 Z" fill="${c}" stroke="${ink}" stroke-width="4"/><path d="M78 70 C70 100 74 140 90 156 M122 70 C130 100 126 140 110 156 M100 66 V158" fill="none" stroke="${d}" stroke-width="3"/><ellipse cx="78" cy="132" rx="12" ry="9" fill="#e8a33c" opacity=".7"/>`;
    if (s === 'zucchini') return `<rect x="66" y="44" width="68" height="120" rx="32" fill="${c}" stroke="${ink}" stroke-width="4"/><path d="M80 58 V150 M120 58 V150" stroke="${d}" stroke-width="3"/>`;
    if (s === 'spaghetti') return `<ellipse cx="100" cy="106" rx="52" ry="52" fill="${c}" stroke="${ink}" stroke-width="4"/>`;
    return `<ellipse cx="100" cy="108" rx="66" ry="52" fill="${c}" stroke="${ink}" stroke-width="4"/><path d="M70 64 C60 90 62 130 74 156 M130 64 C140 90 138 130 126 156 M100 58 V160" fill="none" stroke="${d}" stroke-width="3"/>`;
  }
  function wig(j) {
    if (j.shape === 'spaghetti') return `<path d="M50 100 C40 70 60 40 80 50 C86 30 114 30 120 50 C140 40 160 70 150 100 M58 80 c6 -8 10 4 16 -4 s10 4 16 -4 s10 4 16 -4 s10 4 16 -4 s10 4 16 -4 M48 108 c-6 10 4 18 -2 28 M152 108 c6 10 -4 18 2 28" fill="none" stroke="#c9a227" stroke-width="5" stroke-linecap="round"/>`;
    const w = j.wig, big = j.shape === 'pumpkin' ? 1.2 : 1, xs = j.shape === 'pumpkin' ? [36, 164] : j.shape === 'zucchini' ? [56, 144] : [48, 152];
    let s = '';
    for (const [i, y] of [[0, 70], [1, 96], [2, 122]]) s += `<circle cx="${xs[0]}" cy="${y}" r="${13*big}" fill="${w}" stroke="${ink}" stroke-width="3"/><circle cx="${xs[1]}" cy="${y}" r="${13*big}" fill="${w}" stroke="${ink}" stroke-width="3"/>`;
    s += `<path d="M58 54 C70 24 130 24 142 54 C130 46 70 46 58 54 Z" fill="${w}" stroke="${ink}" stroke-width="3"/>`;
    for (const x of [74, 100, 126]) s += `<circle cx="${x}" cy="${x === 100 ? 30 : 36}" r="${12*big}" fill="${w}" stroke="${ink}" stroke-width="3"/>`;
    if (j.gold) s += `<path d="M78 14 L86 2 L94 12 L100 0 L106 12 L114 2 L122 14 Z" fill="#e0b52b" stroke="${ink}" stroke-width="3"/>`;
    return s;
  }
  function face(j) {
    let s = '';
    const b = j.brows;
    if (b === 'stern') s += `<path d="M72 86 L92 92 M128 86 L108 92" stroke="${ink}" stroke-width="4.5" stroke-linecap="round"/>`;
    if (b === 'angry') s += `<path d="M72 82 L94 94 M128 82 L106 94" stroke="${ink}" stroke-width="5" stroke-linecap="round"/>`;
    if (b === 'relaxed') s += `<path d="M74 88 Q84 82 94 88 M106 88 Q116 82 126 88" fill="none" stroke="${ink}" stroke-width="4" stroke-linecap="round"/>`;
    const e = j.eyes;
    if (e === 'glasses') s += `<circle cx="84" cy="106" r="11" fill="#fff" fill-opacity=".55" stroke="${ink}" stroke-width="3"/><circle cx="116" cy="106" r="11" fill="#fff" fill-opacity=".55" stroke="${ink}" stroke-width="3"/><path d="M95 106 H105" stroke="${ink}" stroke-width="3"/><circle cx="85" cy="108" r="3.5" fill="${ink}"/><circle cx="115" cy="108" r="3.5" fill="${ink}"/>`;
    if (e === 'open') s += `<circle cx="86" cy="106" r="8" fill="#fff" stroke="${ink}" stroke-width="3"/><circle cx="114" cy="106" r="8" fill="#fff" stroke="${ink}" stroke-width="3"/><circle cx="87" cy="107" r="3.5" fill="${ink}"/><circle cx="113" cy="107" r="3.5" fill="${ink}"/>`;
    if (e === 'smug') s += `<path d="M78 106 Q86 100 94 106 M106 106 Q114 100 122 106" fill="none" stroke="${ink}" stroke-width="4" stroke-linecap="round"/>`;
    if (e === 'sleepy') s += `<path d="M76 104 Q86 110 96 104 M104 104 Q114 110 124 104" fill="none" stroke="${ink}" stroke-width="4" stroke-linecap="round"/>`;
    const m = j.mouth;
    if (m === 'frown') s += `<path d="M88 132 Q100 124 112 132" fill="none" stroke="${ink}" stroke-width="4" stroke-linecap="round"/>`;
    if (m === 'smile') s += `<path d="M86 126 Q100 138 114 126" fill="none" stroke="${ink}" stroke-width="4" stroke-linecap="round"/>`;
    if (m === 'flat') s += `<path d="M88 130 H112" stroke="${ink}" stroke-width="4" stroke-linecap="round"/>`;
    if (m === 'yawn') s += `<ellipse cx="100" cy="132" rx="9" ry="11" fill="#7a2a1a" stroke="${ink}" stroke-width="3"/>`;
    return s;
  }
  // Placeholder art: one judge for now (Judge I.M. Wright). The drawn cast below stays for later.
  function img(key, cls) { return `<img class="jimg ${cls || ''}" src="img/judge.webp" alt="Judge I.M. Wright">`; }
  function svg(key, cls) {
    const j = J[key] || J.right;
    return `<svg class="${cls || ''}" viewBox="0 0 200 220" role="img" aria-label="${j.name}">
      <path d="M40 220 C40 176 64 150 100 150 C136 150 160 176 160 220 Z" fill="#26222e" stroke="${ink}" stroke-width="4"/>
      ${j.gold ? `<path d="M76 154 Q100 176 124 154" fill="none" stroke="#e0b52b" stroke-width="6"/>` : ''}
      <path d="M86 152 L100 182 L114 152 Z" fill="#fff" stroke="${ink}" stroke-width="3"/>
      ${wig(j)}${head(j)}${face(j)}</svg>`;
  }
  return {list: J, svg: img, drawn: svg, ink};
})();

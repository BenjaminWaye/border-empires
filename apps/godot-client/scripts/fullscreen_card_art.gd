class_name FullscreenCardArt
extends RefCounted
## The cards' inline art, copied from the web: the Town Captured hero
## (client-town-capture.ts artSvg), the Waystation Activated hero
## (client-waystation-activation.ts heroSvg) and the House Charge emblems
## (client-house-charge-emblems.ts) with their classes' fills inlined. The
## celebration shows an emblem outside a .hc-card, where --hc-frame-hi is
## unset, so its cells fall back to SVG's initial black fill.

const TOWN_CAPTURE := """<svg viewBox="0 0 520 168" preserveAspectRatio="xMidYMid slice" fill="none" xmlns="http://www.w3.org/2000/svg">
  <defs>
    <linearGradient id="tcSky" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#3a2413"/>
      <stop offset="55%" stop-color="#7a4a24"/>
      <stop offset="100%" stop-color="#c9863f"/>
    </linearGradient>
    <radialGradient id="tcSun" cx="50%" cy="50%" r="50%">
      <stop offset="0%" stop-color="#ffe6a8"/>
      <stop offset="100%" stop-color="#ffbb5c" stop-opacity="0"/>
    </radialGradient>
  </defs>
  <rect x="0" y="0" width="520" height="168" fill="url(#tcSky)"/>
  <circle cx="410" cy="52" r="60" fill="url(#tcSun)"/>
  <circle cx="410" cy="52" r="22" fill="#ffe3a3" opacity="0.9"/>
  <g stroke="#ffe3a3" stroke-width="3" opacity="0.55">
    <line x1="410" y1="18" x2="410" y2="6"/>
    <line x1="410" y1="86" x2="410" y2="98"/>
    <line x1="378" y1="52" x2="366" y2="52"/>
    <line x1="442" y1="52" x2="454" y2="52"/>
    <line x1="386" y1="28" x2="378" y2="20"/>
    <line x1="434" y1="76" x2="442" y2="84"/>
    <line x1="434" y1="28" x2="442" y2="20"/>
    <line x1="386" y1="76" x2="378" y2="84"/>
  </g>
  <path d="M0 118 Q120 96 260 112 T520 100 V168 H0 Z" fill="#2a1a0d" opacity="0.9"/>
  <g fill="#1c110a">
    <rect x="24" y="96" width="34" height="44" />
    <polygon points="20,96 62,96 41,76" />
    <rect x="66" y="108" width="26" height="32" />
    <polygon points="63,108 95,108 79,92" />
    <rect x="118" y="86" width="30" height="54" />
    <polygon points="114,86 152,86 133,64" />
    <rect x="154" y="102" width="22" height="38" />
    <circle cx="165" cy="94" r="9" fill="none" stroke="#1c110a" stroke-width="3"/>
    <rect x="212" y="70" width="20" height="70" />
    <polygon points="207,70 237,70 222,50" />
    <rect x="238" y="98" width="30" height="42" />
    <polygon points="234,98 272,98 253,80" />
    <rect x="300" y="90" width="26" height="50" />
    <polygon points="296,90 330,90 313,70" />
    <rect x="330" y="106" width="22" height="34" />
    <rect x="360" y="94" width="28" height="46" />
    <polygon points="356,94 392,94 374,74" />
  </g>
  <g stroke="#0f0904" stroke-width="3" fill="none" opacity="0.85">
    <path d="M30 96 V70"/>
    <path d="M76 108 V88"/>
    <path d="M340 106 V82"/>
  </g>
  <g fill="#0f0904" opacity="0.5">
    <ellipse cx="30" cy="64" rx="9" ry="5"/>
    <ellipse cx="76" cy="82" rx="8" ry="4"/>
    <ellipse cx="340" cy="76" rx="9" ry="5"/>
  </g>
  <g fill="#0f0904" opacity="0.75">
    <circle cx="222" cy="62" r="5"/>
    <circle cx="165" cy="94" r="2.4"/>
  </g>
  <path d="M0 150 Q140 130 260 146 T520 134 V168 H0 Z" fill="#150c06"/>
</svg>"""

const WAYSTATION := """<svg viewBox="0 0 520 168" preserveAspectRatio="xMidYMid slice" fill="none" xmlns="http://www.w3.org/2000/svg">
  <defs>
    <linearGradient id="wsSky" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#241a12"/>
      <stop offset="55%" stop-color="#4a3420"/>
      <stop offset="100%" stop-color="#8a6236"/>
    </linearGradient>
    <radialGradient id="wsLensGlow" cx="50%" cy="50%" r="50%">
      <stop offset="0%" stop-color="#aef2ff"/>
      <stop offset="100%" stop-color="#4fd8f0" stop-opacity="0"/>
    </radialGradient>
  </defs>
  <rect x="0" y="0" width="520" height="168" fill="url(#wsSky)"/>
  <path d="M0 130 Q140 112 260 124 T520 116 V168 H0 Z" fill="#241708" opacity="0.9"/>
  <g fill="#1c130a">
    <rect x="70" y="120" width="40" height="12" rx="2"/>
    <rect x="78" y="132" width="24" height="8"/>
  </g>
  <ellipse cx="90" cy="140" rx="14" ry="6" fill="#150d05"/>
  <g fill="#17100a">
    <rect x="150" y="98" width="46" height="34" rx="2"/>
    <polygon points="146,98 200,98 173,80"/>
    <rect x="168" y="112" width="10" height="20"/>
  </g>
  <rect x="256" y="76" width="8" height="56" fill="#1c130a"/>
  <g stroke="#1c130a" stroke-width="3" opacity="0.85">
    <line x1="252" y1="90" x2="268" y2="90"/>
    <line x1="252" y1="108" x2="268" y2="108"/>
    <line x1="252" y1="122" x2="268" y2="122"/>
  </g>
  <rect x="238" y="126" width="44" height="10" rx="2" fill="#170f08"/>
  <circle cx="260" cy="62" r="26" fill="url(#wsLensGlow)"/>
  <circle cx="260" cy="62" r="11" fill="#bdf5ff" opacity="0.95"/>
  <circle cx="260" cy="62" r="11" fill="none" stroke="#1c130a" stroke-width="3"/>
  <g stroke="#1c130a" stroke-width="2.4" opacity="0.9">
    <line x1="260" y1="49" x2="260" y2="41"/>
    <line x1="260" y1="75" x2="260" y2="83"/>
    <line x1="247" y1="62" x2="239" y2="62"/>
    <line x1="273" y1="62" x2="281" y2="62"/>
    <line x1="250" y1="52" x2="244" y2="46"/>
    <line x1="270" y1="72" x2="276" y2="78"/>
    <line x1="270" y1="52" x2="276" y2="46"/>
    <line x1="250" y1="72" x2="244" y2="78"/>
  </g>
  <line x1="260" y1="41" x2="260" y2="30" stroke="#1c130a" stroke-width="3"/>
  <line x1="252" y1="32" x2="268" y2="30" stroke="#1c130a" stroke-width="3"/>
  <g fill="#1c130a">
    <rect x="330" y="118" width="28" height="22"/>
    <rect x="362" y="112" width="22" height="28"/>
    <circle cx="410" cy="128" r="16"/>
    <rect x="404" y="112" width="12" height="10"/>
  </g>
  <g stroke="#0f0904" stroke-width="2" opacity="0.6">
    <line x1="335" y1="118" x2="335" y2="140"/>
    <line x1="352" y1="118" x2="352" y2="140"/>
    <line x1="410" y1="112" x2="410" y2="144"/>
    <line x1="394" y1="128" x2="426" y2="128"/>
  </g>
  <path d="M0 148 Q140 132 260 144 T520 134 V168 H0 Z" fill="#140c05"/>
</svg>"""

const EMBLEMS := {
	"CHARTER": '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 16" width="24" height="16"><g fill="#000000"><rect x="1" y="8" width="5" height="4"/><polygon points="0.5,8 3.5,5.5 6.5,8"/><rect x="18" y="8" width="5" height="4"/><polygon points="17.5,8 20.5,5.5 23.5,8"/></g><g fill="#e9dcb8" opacity="0.85"><rect x="7" y="10.2" width="2.2" height="1.1"/><rect x="10.4" y="10.2" width="2.2" height="1.1"/><rect x="13.8" y="10.2" width="2.2" height="1.1"/></g><rect fill="#1b241a" x="3" y="10" width="1" height="2"/><rect fill="#1b241a" x="20" y="10" width="1" height="2"/></svg>',
	"SEAT": '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 16" width="24" height="16"><g fill="#000000"><rect x="8" y="5" width="8" height="10"/><rect x="8" y="3" width="2" height="2"/><rect x="11" y="3" width="2" height="2"/><rect x="14" y="3" width="2" height="2"/><rect x="5" y="10" width="3" height="5"/><rect x="16" y="10" width="3" height="5"/></g><rect fill="#1b241a" x="11" y="11" width="2" height="4"/><rect fill="#1b241a" x="11.5" y="7" width="1" height="2"/></svg>',
	"METROPOLIS": '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 16" width="24" height="16"><g fill="#000000"><rect x="3" y="7" width="4" height="8"/><polygon points="3,7 5,4 7,7"/><rect x="10" y="3" width="4" height="12"/><polygon points="10,3 12,0.5 14,3"/><rect x="17" y="6" width="4" height="9"/><polygon points="17,6 19,3 21,6"/><rect x="1" y="14" width="22" height="1"/></g><rect fill="#1b241a" x="4.5" y="11" width="1" height="2"/><rect fill="#1b241a" x="11.5" y="7" width="1" height="2"/><rect fill="#1b241a" x="11.5" y="11" width="1" height="2"/><rect fill="#1b241a" x="18.5" y="10" width="1" height="2"/></svg>',
	"SURVEY": '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 16" width="24" height="16"><g fill="#000000"><polygon points="3,11 6,8 10,8.5 13,6.5 17,7.5 21,10 19,13 14,14 8,13.5 4,13"/></g><rect fill="#1b241a" x="12.6" y="2" width="0.7" height="5"/><polygon fill="#e9dcb8" points="13.3,2 17,3.2 13.3,4.4"/></svg>',
	"DESERT": '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 16" width="24" height="16"><circle fill="#f2c96a" opacity="0.9" cx="18.5" cy="4" r="2"/><g fill="#000000"><path d="M0,14 Q5,7 11,12 Q15,9 19,11 Q22,10 24,12 L24,16 L0,16 Z"/></g></svg>',
	"TUNDRA": '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 16" width="24" height="16"><g fill="#000000"><polygon points="0,15 6,5 10,10 14,3 20,11 22,9 24,12 24,15"/></g><g fill="#f4f7f8"><polygon points="6,5 7.6,7.6 4.4,7.6"/><polygon points="14,3 16,6.2 12,6.2"/></g></svg>',
	"RELIC": '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 16" width="24" height="16"><rect fill="#c8a5ff" fill-opacity="0.7" x="11.3" y="0" width="1.4" height="9"/><g fill="#000000"><rect x="7" y="13" width="10" height="2"/><rect x="8.5" y="11" width="7" height="2"/><rect x="10" y="9" width="4" height="2"/></g></svg>',
	"CORRECTION": '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 16" width="24" height="16"><g fill="#000000"><rect x="6" y="1" width="1" height="14"/><polygon points="7,2 17,2 15,5.5 17,9 7,9"/></g><g fill="#e9dcb8"><polygon points="20,1 21,2 10,14 9,13"/><rect x="8" y="12" width="4" height="1" transform="rotate(-48 10 12.5)"/></g></svg>',
}

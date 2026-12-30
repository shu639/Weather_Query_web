// A small, self-contained lake print. All coordinates are in the 1120 × 320 viewBox.
const pine = (x, y, scale) =>
  `<use href="#pine" transform="translate(${x} ${y}) scale(${scale})"/>`;

function sky(icon, night) {
  const clear = ['sun', 'moon', 'partly', 'partly-night'].includes(icon);
  const snow = icon === 'snow';
  const rain = ['rain', 'drizzle', 'storm', 'sleet'].includes(icon);
  const stars = night && clear ? Array.from({ length: 30 }, (_, i) =>
    `<circle cx="${415 + i * 83 % 691}" cy="${10 + i * 37 % 99}" r="${i % 3 ? .8 : 1.25}"/>`
  ).join('') : '';
  const sun = `<circle r="62" opacity=".1"/><circle r="47" opacity=".17"/><circle r="34" fill="url(#sun)"/>`;
  const moon = `<circle r="43" opacity=".07"/><path d="M5 -27A27 27 0 1 0 26 11A24 24 0 0 1 5 -27"/>`;

  return `
    <rect width="1120" height="222" fill="url(#sky)"/>
    <g fill="#fffbdc">${stars}
      ${clear ? `<g class="orb" transform="translate(804 76)">${night ? moon : sun}</g>` : ''}
    </g>
    <g fill="var(--clouds)">
      <path opacity=".5" d="M377 46h141l-53 2zm267 -13h73l-53 2zm255 17h197l-121 4zm95 14h96l-82 2z"/>
      <g class="wisp">
        <use href="#cloud" transform="translate(478 105) scale(.9 .83)"/>
        <use class="east-cloud" href="#cloud" transform="translate(935 66) scale(.66 .65)" opacity=".84"/>
        ${!clear ? '<use href="#cloud" transform="translate(717 91) scale(1.55 1.7)"/>' : ''}
        ${icon.startsWith('partly') ? '<g class="orb" transform="translate(741 106)"><use href="#cloud" transform="scale(.64 .6)"/></g>' : ''}
      </g>
    </g>
    ${clear && !night ? `<g class="gulls" fill="var(--ridge)">
      <path d="M694 81q6 -3 11 2q4 -7 13 -6q-9 2 -12 10q-5 -5 -12 -6zm26 -13q6 -4 11 0q2 -5 9 -6q-6 3 -8 9q-5 -5 -12 -3zm-35 4q-5 -5 -11 -3q6 0 11 6q1 -5 6 -7q-5 0 -6 4z"/>
    </g>` : ''}
    ${icon === 'storm' ? '<path fill="#fff1ab" class="bolt" d="M872 65l-29 35h17l-23 47 45 -57h-20l20 -25z"/>' : ''}
    ${rain || snow ? `<pattern id="drops" width="57" height="71" patternUnits="userSpaceOnUse">
      ${snow || icon === 'sleet' ? '<path d="M9 15h.1M44 41h.1M29 64h.1" stroke-width="4"/>' : ''}
      ${rain ? '<path d="M9 9l-5 10M50 39l-5 10M26 55l-4 8M32 4l-3 6"/>' : ''}
    </pattern>` : ''}`;
}

function mountains() {
  return `
    <path fill="var(--far)" d="M0 194L330 180 436 138 448 140 465 125 484 133 510 116 538 130 547 127 576 144 627 114 651 127 679 119 743 155 777 152 824 169 907 153 936 136 952 136 978 118 990 120 1046 91 1078 98 1120 84V221H0Z"/>
    <g class="peak">
      <path fill="var(--peak)" d="M540 216L701 179 789 152 840 129 864 112 885 94 895 91 907 92 922 110 943 125 986 145 1070 169V222H540Z"/>
      <path fill="var(--shadow)" d="M896 91L907 92 922 110 943 125 986 145 1070 169V203L840 188 863 169 910 162 886 153 920 151 911 143 929 144 895 120 907 140 882 125 895 119 884 111Z"/>
      <path fill="var(--snow)" d="M802 147L840 129 864 112 885 94 895 91 907 92 922 110 943 125 964 135 936 127 918 115 928 127 915 121 903 108 909 120 895 108 887 121 889 108 876 114 859 131 865 121 844 133 851 125 832 139Z"/>
      <path fill="var(--snow)" opacity=".72" d="M837 140l29 -16 -10 9 -28 13zm37 -18l-16 21 4 -12zm68 13l24 6 17 7 -24 -4zm-162 24l48 -12 -21 9z"/>
    </g>
    <path fill="var(--mid)" d="M0 201L429 184 474 162 518 173 562 150 585 162 612 155 651 178 681 172 726 185 793 174 806 176 859 162 884 164 907 158 939 160 995 138 1018 141 1098 113 1120 117V224H0Z"/>
    <path fill="var(--ridge)" d="M0 208L392 188 493 203 527 197 591 178 610 182 627 180 653 193 706 202 737 209 800 194 864 189 917 177 939 178 1018 151 1041 154 1120 124V227H0Z"/>
    <path fill="var(--haze)" opacity=".6" d="M466 195l160 -4 84 4zm296 -18l116 -5 34 2zm164 -22l135 -9 -54 8zM562 182h70l-18 2z"/>
    <path fill="var(--forest)" d="M0 218L472 195 515 196 570 207 616 202 670 217 708 219 795 215 837 211 874 203 911 201 966 182 1036 179 1120 143V227H0Z"/>
    <g fill="var(--forest)">
      ${Array.from({ length: 35 }, (_, i) => pine(866 + i * 7, 208 - i * 1.37, (12 + i * 7 % 13) / 100)).join('')}
    </g>`;
}

function lake(icon) {
  const glow = ['sun', 'moon', 'partly', 'partly-night'].includes(icon);
  return `
    <path fill="url(#water)" d="M0 221H1120V320H0Z"/>
    <path fill="var(--forest)" opacity=".32" d="M391 222h297l-76 6 -75 9 -27 13 -42 -7zm394 0h335v87l-94 -21 -74 -37 -84 -15z"/>
    <path fill="var(--forest)" opacity=".24" d="M511 261l148 -6 -22 6zm397 -16l195 24 -48 24 -36 -8 5 -8 -79 -10 33 -1zM714 308l56 -9 29 5 76 4z"/>
    <g fill="none" stroke-linecap="round">
      <path stroke="var(--haze)" opacity=".68" stroke-width="1.5" d="M0 222h922m-474 9h78m34 -4h102m-103 13h89m14 18h47m13 0h9m-25 -19h50m102 9h26m9 -11h80m-349 37h98m-50 12h24m129 -5h84m-59 16h79m6 0h20m-46 -30h65m-395 41h125m23 -6h28"/>
      <path stroke="var(--forest)" opacity=".55" stroke-width="2" d="M459 237h78m96 10h61m10 19h38m19 5h52m-226 25h74m32 -13h55m34 10h89m10 -37h78m-69 50h89m-42 -23h56m-57 -50h37"/>
      ${glow ? `<g stroke="var(--shine)" class="light-trail">
        <path stroke-width="1.8" d="M768 222h57m-16 4h-17m-36 2h41m8 4h32m-21 4h-39m26 6h24m-36 3h-33m40 5h28m-65 5h27m-6 5h59m-71 7h23m-54 8h51m-12 6h32m-33 8h-18m-42 13h36m10 10h47"/>
        <path stroke-width="3" d="M784 230h24m-8 10h-19m-16 11h26m-34 11h13m-16 21h15m-16 9h43"/>
      </g>` : ''}
    </g>`;
}

function lighthouse(night) {
  return `
    <g class="cape">
      <path fill="var(--pines)" d="M856 236L888 226 902 223 913 215 946 211 969 200 992 207 1031 189 1120 185V263L1030 249Z"/>
      <g fill="var(--pines)">
        ${pine(951, 215, .35)}${pine(937, 216, .24)}${pine(1076, 210, .75)}${pine(1057, 207, .59)}${pine(1045, 209, .44)}
      </g>
      <g transform="translate(994 123)">
        <path fill="var(--walls)" d="M-9 29H9L16 86H-16Z"/>
        <path fill="var(--roof)" d="M-10 39H10L12 57H-12Z"/>
        <path fill="var(--ink)" opacity=".25" d="M1 29H9L16 86H2Z"/>
        <path fill="var(--ink)" d="M-9 10H9V26H-9ZM-14 24H14V29H-14ZM-4 74H3V86H-4ZM-3 61H1V67H-3ZM-3 43H1V49H-3Z"/>
        <path stroke="var(--ink)" stroke-width="2" d="M0 -6V2M-13 24V19H13V24"/>
        <path fill="var(--roof)" d="M-13 11L0 1 13 11Z"/>
        <path fill="#ffdc88" d="M-6 13H-1V22H-6ZM1 13H6V22H1Z"/>
        ${night ? '<circle cy="17" r="26" fill="url(#lamp)"/>' : ''}
        <path fill="var(--walls)" d="M9 84V68L21 57 44 68V84Z"/>
        <path fill="var(--roof)" d="M6 69L20 56H36L50 69H33L20 60 10 69Z"/>
        <path fill="var(--ink)" opacity=".3" d="M31 69H44V84H31Z"/>
        <path fill="var(--window)" d="M18 70H23V76H18ZM34 72H38V78H34Z"/>
      </g>
      <path fill="var(--moss)" d="M890 233L915 221 952 213 964 205 981 206 987 203 1018 203 1041 199 1087 207 1112 235Z"/>
      <path fill="var(--pines)" d="M860 236L922 224 954 224 977 211 990 218 1021 214 1062 207 1120 201V266L941 239Z"/>
      <path fill="var(--rock)" d="M846 237L884 228 901 231 914 224 944 227 956 219 969 219 986 225 1009 224 1044 236 1060 245H944Z"/>
      <path fill="var(--ink)" opacity=".75" d="M846 237L878 233 901 231 909 235 926 228 937 232 959 224 952 233 969 231 975 223 992 228 1017 225 1056 240 1076 258 986 245Z"/>
      <path stroke="var(--haze)" fill="none" stroke-width="2" d="M844 238h76m-24 4h87m-31 4h45"/>
    </g>`;
}

function sailboat() {
  return `
    <g class="boat" transform="translate(821 276)">
      <path fill="var(--ink)" opacity=".33" d="M-27 4H30L16 8 -7 10 10 12 -14 15 4 17 -18 18 -4 15 -23 13 -12 10Z"/>
      <path fill="var(--ink)" d="M-33 -7Q-14 -3 28 -6L19 1H-24Z"/>
      <path fill="var(--roof)" d="M-32 -7Q-14 -4 28 -6L25 -3H-26Z"/>
      <path stroke="var(--ink)" stroke-width="1.6" d="M1 -65V-3"/>
      <path fill="var(--sail)" d="M-1 -58Q-19 -38 -26 -12L-1 -9ZM4 -49L24 -10 4 -9Q10 -22 4 -49Z"/>
      <path fill="var(--ink)" opacity=".12" d="M-1 -58Q-14 -29 -11 -10L-1 -9Z"/>
      <path fill="var(--roof)" d="M2 -64L17 -61 2 -58Z"/>
      <path stroke="var(--haze)" stroke-width="1.5" d="M-50 2H40M46 2H55M-39 7H0"/>
    </g>`;
}

function shore() {
  return `
    <g fill="var(--pines)">
      <path d="M906 320L985 274 1041 241 1082 193 1120 178V320Z"/>
      ${pine(1045, 256, .48)}${pine(1091, 243, 1.12)}${pine(1065, 250, .78)}
    </g>
    <path fill="var(--moss)" d="M936 320L971 288 1013 271 1048 246 1079 244 1120 226V320Z"/>
    <g fill="var(--ink)">
      <path d="M857 320L870 315 891 312 906 301 929 299 952 288 969 292 987 281 1011 281 1055 260 1079 251 1120 238V320Z"/>
      ${pine(1036, 278, .67)}${pine(1018, 284, .37)}${pine(993, 298, .55)}${pine(1116, 268, 1.84)}
    </g>`;
}

let serial = 0;
export function paintScene(container, icon, isDay) {
  const night = isDay === false;
  const weather = ['sun', 'moon', 'partly', 'partly-night', 'cloud', 'fog',
    'rain', 'drizzle', 'snow', 'storm', 'sleet'].includes(icon) ? icon : 'unknown';
  const muted = !['sun', 'moon', 'partly', 'partly-night'].includes(weather);
  const precip = ['rain', 'drizzle', 'snow', 'storm', 'sleet'].includes(weather);

  const scene = `
    <div class="lake-print" aria-hidden="true" data-sky="${weather}" data-night="${night}" data-muted="${muted}">
      <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1120 320" preserveAspectRatio="xMaxYMid slice" focusable="false">
        <defs>
          <pattern id="paper" width="12" height="10" patternUnits="userSpaceOnUse">
            <path fill="#fff" d="M2 0h2v1H2zM8 1h1v1H8zM0 4h1v2H0zM6 4h2v1H6zM10 7h2v1h-2zM4 8h1v1H4z"/>
            <path fill="#153a5a" d="M5 2h1v1H5zM1 3h1v1H1zM9 4h1v1H9zM6 6h1v1H6zM2 7h1v1H2zM8 9h1v1H8z"/>
          </pattern>
          <linearGradient id="sky" x2="0" y2="1">
            <stop stop-color="var(--sky)"/><stop offset=".94" stop-color="var(--horizon)"/>
          </linearGradient>
          <linearGradient id="water" x2="0" y2="1">
            <stop stop-color="var(--shallows)"/><stop offset="1" stop-color="var(--depth)"/>
          </linearGradient>
          <linearGradient id="sun" x2="0" y2="1">
            <stop stop-color="#ffdb76"/><stop offset="1" stop-color="#ffab54"/>
          </linearGradient>
          <radialGradient id="lamp"><stop stop-color="#ffde8b"/><stop offset="1" stop-color="#ffde8b" stop-opacity="0"/></radialGradient>
          <path id="cloud" d="M0 0Q19 -5 36 -4Q38 -14 55 -14C64 -42 100 -44 112 -19Q128 -23 133 -11Q163 -12 169 -5L218 -1 112 2ZM4 7H141L56 10Z"/>
          <path id="pine" d="M0 -100L6 -81 4 -82 11 -71 5 -72 15 -59 7 -61 19 -46 10 -49 24 -31 12 -34 28 -15 7 -20 3 -17 3 0H-4V-17L-14 -14 -12 -18 -27 -14 -13 -31 -23 -29 -10 -46 -19 -43 -9 -57 -16 -55 -6 -70 -11 -68 -4 -82 -7 -80Z"/>
          <linearGradient id="mist" x2="0" y2="1">
            <stop stop-color="var(--haze)" stop-opacity="0"/>
            <stop offset=".53" stop-color="var(--haze)" stop-opacity=".87"/>
            <stop offset=".80" stop-color="var(--haze)" stop-opacity=".42"/>
            <stop offset=".9" stop-color="var(--haze)" stop-opacity=".83"/>
            <stop offset="1" stop-color="var(--haze)" stop-opacity="0"/>
          </linearGradient>
        </defs>
        ${sky(weather, night)}
        ${mountains()}
        ${lake(weather)}
        ${lighthouse(night)}
        ${weather !== 'storm' && weather !== 'unknown' ? sailboat() : ''}
        ${weather === 'fog' ? '<rect fill="url(#mist)" y="65" width="1120" height="189"/>' : ''}
        ${shore()}
        <rect width="1120" height="320" fill="url(#paper)" opacity=".04"/>
        ${precip ? '<rect class="precip" x="0" y="-71" width="1120" height="391" fill="url(#drops)"/>' : ''}
      </svg>
    </div>`;

  // Reference only this illustration's definitions, even in a gallery of conditions.
  const id = `lake-${++serial}-`;
  container.innerHTML = scene.replaceAll('id="', `id="${id}`)
    .replaceAll('href="#', `href="#${id}`).replaceAll('url(#', `url(#${id}`);
}

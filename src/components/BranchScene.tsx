import { memo, useId } from 'react';

// A decorative isometric Git graph. The reporting charts always use API data.
const colors = [
  ['#255097','#193a70','#122749'],
  ['#3070da','#1f4c95','#153872'],
  ['#78abff','#327df9','#275eb8'],
  ['#b8d4ff','#7daefe','#3e87ff'],
  ['#eaf2ff','#bed7ff','#7badff'],
  ['#ffffff','#dbe8ff','#a9c6fb'],
];

// Back to front, in screen space. Each column has a base, height and material.
const rows = [
  [82, [0,0,0,0,9,12,8,11,15,13,8,0]],
  [96, [0,0,0,10,17,31,18,26,42,27,12,8]],
  [110,[0,0,9,14,21,24,42,19,33,67,32,9]],
  [124,[0,9,12,19,45,31,52,24,40,29,20,15]],
  [138,[9,14,17,32,18,57,34,23,69,36,25,10]],
  [152,[0,11,24,18,33,27,18,39,22,36,16,8]],
  [166,[0,0,10,15,27,18,15,26,33,18,9,0]],
  [180,[0,0,0,10,12,11,8,13,17,10,0,0]],
] as const;

export const BranchScene = memo(function BranchScene() {
  const id = useId().replace(/:/g, '');
  return (
    <svg className="branch-scene" aria-hidden="true" viewBox="0 0 700 200" fill="none">
      <defs>
        <pattern width="56" height="28" patternUnits="userSpaceOnUse" id={id+'grid'}>
          <path d="M0 14 28 0 56 14 28 28Z" stroke="#dbe8fe" strokeOpacity=".14" strokeWidth=".7"/>
          <circle cx="28" r="1.4" fill="#c6dcfe" opacity=".36" />
        </pattern>
        <linearGradient id={id+'edge'} x2="0" y2="1">
          <stop stopColor="#091934" stopOpacity="0"/><stop offset="1" stopColor="#0e192c" stopOpacity=".36"/>
        </linearGradient>
      </defs>
      <path d="M0 -60H740V260H0Z" fill={`url(#${id}grid)`}/>
      <g strokeLinejoin="round" strokeWidth=".7">
        {rows.map(([y, heights], row) => heights.map((h, column) => {
          if (!h) return null;
          const x = 56 + column * 56 + row % 2 * 28;
          const index = h === 45 || h === 39 || h === 33 && row === 2 ? 5 :
            h >= 57 ? 4 : h >= 32 ? 3 : h >= 20 ? 2 : h >= 13 ? 1 : 0;
          const [top, left, right] = colors[index];
          return (
            <g key={column} transform={`translate(${x} ${y-h})`}>
              <path fill={left} d={`M-25 0 0 12.5v${h}l-25-12.5Z`}/>
              <path fill={right} d={`M25 0 0 12.5v${h}l25-12.5Z`}/>
              <path fill={`url(#${id}edge)`} d={`M-25 0 0 12.5 25 0v${h}l-25 12.5-25-12.5Z`}/>
              <path fill={top} d="M-25 0 0-12.5 25 0 0 12.5Z" stroke="#edf4ff" strokeOpacity=".28"/>
            </g>
          );
        }))}
      </g>
      <g className="branch-route">
        <path d="M80 148 262 57Q280 48 298 57L402 109Q420 118 438 109L662 -8M280 53 335 26Q350 19 365 26L476 85"
          stroke="#122d59" strokeWidth="6" opacity=".32" transform="translate(0 4)" />
        <path d="M280 53 335 26Q350 19 365 26L476 85" stroke="#8fc3ff" strokeWidth="3.5"/>
        <path d="M80 148 262 57Q280 48 298 57L402 109Q420 118 438 109L662 -8"
          stroke="#f1f6ff" strokeWidth="3.5" strokeLinecap="round"/>
        {[[122,127],[210,83],[280,53],[350,83],[420,113],[532,62],[584,36],[350,23]].map(([x,y],i) => (
          <g key={i} transform={`translate(${x} ${y})`}>
            <ellipse cy="5" rx="12" ry="7.5" fill="#15376f"/>
            <ellipse cy="2.5" rx="12" ry="7.5" fill={i===7 ? '#5f93dd' : '#76a9ff'}/>
            <ellipse rx="12" ry="7.5" fill={i===7 ? '#cfe4ff' : '#f4f9ff'}/>
            <ellipse rx="6" ry="3.7" fill="#174084"/>
          </g>
        ))}
      </g>
    </svg>
  );
});

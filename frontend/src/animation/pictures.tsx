// Entity picture library of the run animation (Arena: Edit > Entity Pictures).
// The names match backend/app/engine/model.py PICTURES; Assign Picture can also
// write them as "Picture.Report". Pictures without a colour in their name use
// the entity type's colour. Each is about 16 x 16 canvas units on screen.

import { pictureName } from './pictureNames';

const COLORS: Record<string, string> = { Blue: '#1f5fa8', Red: '#d62728', Green: '#2e9d3a', Yellow: '#f2c200' };
const SKIN = '#f1c27d';
const LINE = '#222';
/** Pictures are drawn in a 12-unit box and shown 30% larger. */
const SCALE = 1.3;

export function EntityPicture({ x, y, color, picture, highlight = false }: {
  x: number; y: number; color: string; picture: string; highlight?: boolean;
}) {
  const name = pictureName(picture);
  const tint = COLORS[name.split(' ')[0]] ?? color;
  let body: React.ReactNode;
  switch (name) {
    case 'Person':
      body = (
        <g>
          <circle cx={x} cy={y - 3.2} r={2.3} fill={color} stroke={LINE} strokeWidth={0.4} />
          <path d={`M${x - 3.4},${y + 5} v-3.2 a3.4,3 0 0 1 6.8,0 v3.2 z`} fill={color} stroke={LINE} strokeWidth={0.4} />
        </g>
      );
      break;
    case 'Man':
      body = (
        <g>
          <circle cx={x} cy={y - 3.6} r={2.1} fill={SKIN} stroke={LINE} strokeWidth={0.4} />
          <rect x={x - 3} y={y - 1.3} width={6} height={4} rx={1} fill="#1f5fa8" stroke={LINE} strokeWidth={0.4} />
          <rect x={x - 2.4} y={y + 2.7} width={4.8} height={3} fill="#333" />
        </g>
      );
      break;
    case 'Woman':
      body = (
        <g>
          <circle cx={x} cy={y - 3.6} r={2.1} fill={SKIN} stroke={LINE} strokeWidth={0.4} />
          <path d={`M${x},${y - 1.4} L${x + 3.6},${y + 5.4} L${x - 3.6},${y + 5.4} z`} fill="#c2185b" stroke={LINE} strokeWidth={0.4} />
        </g>
      );
      break;
    case 'Ball':
    case 'Blue Ball':
    case 'Red Ball':
    case 'Green Ball':
    case 'Yellow Ball':
      body = (
        <g>
          <circle cx={x} cy={y} r={4} fill={tint} stroke={LINE} strokeWidth={0.6} />
          <circle cx={x - 1.3} cy={y - 1.4} r={1.1} fill="white" opacity={0.7} />
        </g>
      );
      break;
    case 'Box':
      body = <rect x={x - 4} y={y - 4} width={8} height={8} fill={color} stroke={LINE} strokeWidth={0.6} />;
      break;
    case 'Package':
      body = (
        <g>
          <rect x={x - 4.5} y={y - 4} width={9} height={8} fill="#c8964b" stroke="#6b4a1f" strokeWidth={0.6} />
          <line x1={x} y1={y - 4} x2={x} y2={y + 4} stroke="#6b4a1f" strokeWidth={0.8} />
          <line x1={x - 4.5} y1={y - 1} x2={x + 4.5} y2={y - 1} stroke="#6b4a1f" strokeWidth={0.5} />
        </g>
      );
      break;
    case 'Report':
    case 'Blue Page':
    case 'Red Page':
    case 'Green Page':
    case 'Yellow Page': {
      const fill = name === 'Report' ? 'white' : tint;
      const ink = name === 'Report' ? color : 'white';
      body = (
        <g>
          <path d={`M${x - 3.5},${y - 5} h5 l2,2 v8 h-7 z`} fill={fill} stroke={name === 'Report' ? color : LINE} strokeWidth={0.8} />
          {[-1.5, 0.5, 2.5].map(dy => <line key={dy} x1={x - 2.3} x2={x + 2.3} y1={y + dy} y2={y + dy} stroke={ink} strokeWidth={0.6} />)}
        </g>
      );
      break;
    }
    case 'Envelope':
      body = (
        <g>
          <rect x={x - 5} y={y - 3.5} width={10} height={7} fill="white" stroke={color} strokeWidth={0.9} />
          <path d={`M${x - 5},${y - 3.5} L${x},${y + 0.8} L${x + 5},${y - 3.5}`} fill="none" stroke={color} strokeWidth={0.9} />
        </g>
      );
      break;
    case 'Telephone':
      body = (
        <g>
          <rect x={x - 4.5} y={y - 1} width={9} height={5.5} rx={1.2} fill={color} stroke={LINE} strokeWidth={0.5} />
          <path d={`M${x - 5},${y - 1.5} q5,-5 10,0`} fill="none" stroke={LINE} strokeWidth={1.6} strokeLinecap="round" />
          <circle cx={x} cy={y + 1.8} r={1.3} fill="white" />
        </g>
      );
      break;
    case 'Truck':
      body = (
        <g>
          <rect x={x - 6} y={y - 4} width={8} height={6} fill={color} stroke={LINE} strokeWidth={0.5} />
          <path d={`M${x + 2},${y - 2} h2.5 l1.5,2 v2 h-4 z`} fill="#555" stroke={LINE} strokeWidth={0.5} />
          <circle cx={x - 3.5} cy={y + 2.8} r={1.4} fill="#222" />
          <circle cx={x + 3.2} cy={y + 2.8} r={1.4} fill="#222" />
        </g>
      );
      break;
    case 'Airplane':
      body = (
        <path fill={color} stroke={LINE} strokeWidth={0.4}
          d={`M${x - 6},${y} L${x + 5},${y - 0.9} Q${x + 6.5},${y} ${x + 5},${y + 0.9} Z M${x},${y - 0.5} L${x - 2},${y - 5} L${x - 0.5},${y - 5} L${x + 2.5},${y - 0.5} Z M${x},${y + 0.5} L${x - 2},${y + 5} L${x - 0.5},${y + 5} L${x + 2.5},${y + 0.5} Z M${x - 6},${y} L${x - 6.5},${y - 3} L${x - 5},${y - 3} L${x - 4},${y} Z`} />
      );
      break;
    case 'Widget':
      body = <polygon points={`${x},${y - 5} ${x + 5},${y} ${x},${y + 5} ${x - 5},${y}`} fill={color} stroke={LINE} strokeWidth={0.6} />;
      break;
    default:
      body = <circle cx={x} cy={y} r={4} fill={color} stroke={LINE} strokeWidth={0.6} />;
  }
  return (
    <g data-picture={name || 'Ball'}>
      {highlight && <circle cx={x} cy={y} r={9.5} fill="none" stroke="#ff8c00" strokeWidth={2} data-testid="step-entity" />}
      <g transform={`translate(${x} ${y}) scale(${SCALE}) translate(${-x} ${-y})`}>{body}</g>
    </g>
  );
}

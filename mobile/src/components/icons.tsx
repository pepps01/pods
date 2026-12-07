// Stroke icons from the Pods design canvas, drawn with react-native-svg.
import type { ColorValue } from 'react-native';
import Svg, { Circle, Path } from 'react-native-svg';

type P = { size?: number; color: ColorValue; filled?: boolean };

const stroke = (color: ColorValue, width = 1.8) => ({
  stroke: color,
  strokeWidth: width,
  strokeLinecap: 'round' as const,
  strokeLinejoin: 'round' as const,
  fill: 'none',
});

export const HomeIcon = ({ size = 24, color, filled }: P) => (
  <Svg width={size} height={size} viewBox="0 0 24 24">
    <Path d="M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6h-6v6H4a1 1 0 0 1-1-1z" {...stroke(color)} fill={filled ? color : 'none'} />
  </Svg>
);
export const ExploreIcon = ({ size = 24, color }: P) => (
  <Svg width={size} height={size} viewBox="0 0 24 24">
    <Circle cx="12" cy="12" r="9" {...stroke(color)} />
    <Path d="m15.5 8.5-2 5-5 2 2-5z" {...stroke(color)} />
  </Svg>
);
export const LibraryIcon = ({ size = 24, color }: P) => (
  <Svg width={size} height={size} viewBox="0 0 24 24">
    <Path d="M4 4h6a2 2 0 0 1 2 2v14a2 2 0 0 0-2-2H4z" {...stroke(color)} />
    <Path d="M20 4h-6a2 2 0 0 0-2 2v14a2 2 0 0 1 2-2h6z" {...stroke(color)} />
  </Svg>
);
export const ProfileIcon = ({ size = 24, color }: P) => (
  <Svg width={size} height={size} viewBox="0 0 24 24">
    <Circle cx="12" cy="8" r="4" {...stroke(color)} />
    <Path d="M4 21a8 8 0 0 1 16 0" {...stroke(color)} />
  </Svg>
);
export const PlusIcon = ({ size = 22, color }: P) => (
  <Svg width={size} height={size} viewBox="0 0 24 24">
    <Path d="M12 5v14M5 12h14" {...stroke(color, 2.2)} />
  </Svg>
);
export const SearchIcon = ({ size = 22, color }: P) => (
  <Svg width={size} height={size} viewBox="0 0 24 24">
    <Circle cx="11" cy="11" r="7" {...stroke(color, 1.9)} />
    <Path d="m20 20-4-4" {...stroke(color, 1.9)} />
  </Svg>
);
export const BellIcon = ({ size = 22, color }: P) => (
  <Svg width={size} height={size} viewBox="0 0 24 24">
    <Path d="M6 9a6 6 0 0 1 12 0c0 6 2.5 7.5 2.5 7.5h-17S6 15 6 9z" {...stroke(color, 1.9)} />
    <Path d="M10 20a2 2 0 0 0 4 0" {...stroke(color, 1.9)} />
  </Svg>
);
export const HeartIcon = ({ size = 24, color, filled }: P) => (
  <Svg width={size} height={size} viewBox="0 0 24 24">
    <Path
      d="M12 20s-7.5-4.6-9.2-9.3C1.7 7.6 3.8 4.5 7 4.5c2 0 3.5 1.1 5 3 1.5-1.9 3-3 5-3 3.2 0 5.3 3.1 4.2 6.2C19.5 15.4 12 20 12 20z"
      {...stroke(color)}
      fill={filled ? color : 'none'}
    />
  </Svg>
);
export const CommentIcon = ({ size = 24, color }: P) => (
  <Svg width={size} height={size} viewBox="0 0 24 24">
    <Path d="M4 5.5A1.5 1.5 0 0 1 5.5 4h13A1.5 1.5 0 0 1 20 5.5v10a1.5 1.5 0 0 1-1.5 1.5H10l-4.5 3.5V17A1.5 1.5 0 0 1 4 15.5z" {...stroke(color)} />
  </Svg>
);
export const BookmarkIcon = ({ size = 24, color, filled }: P) => (
  <Svg width={size} height={size} viewBox="0 0 24 24">
    <Path d="M6 3.5h12v17l-6-4.2-6 4.2z" {...stroke(color)} fill={filled ? color : 'none'} />
  </Svg>
);
export const ShareIcon = ({ size = 24, color }: P) => (
  <Svg width={size} height={size} viewBox="0 0 24 24">
    <Path d="M12 15V3.5M7.5 8 12 3.5 16.5 8" {...stroke(color)} />
    <Path d="M5 12.5V19a1.5 1.5 0 0 0 1.5 1.5h11A1.5 1.5 0 0 0 19 19v-6.5" {...stroke(color)} />
  </Svg>
);
export const FlagIcon = ({ size = 24, color }: P) => (
  <Svg width={size} height={size} viewBox="0 0 24 24">
    <Path d="M5 21V4M5 4h11l-2 4 2 4H5" {...stroke(color)} />
  </Svg>
);

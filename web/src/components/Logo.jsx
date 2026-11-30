// A full rainbow circle: the top half is one device, its reflection the other.
export const Logo = ({ size = 30 }) => (
  <svg class="logo-mark" width={size} height={size} viewBox="0 0 64 64" aria-hidden="true">
    <g fill="none" stroke-width="5.5">
      <path d="M9 32a23 23 0 0 1 46 0" stroke="#ff4d6d" />
      <path d="M16.5 32a15.5 15.5 0 0 1 31 0" stroke="#ff9f1c" />
      <path d="M24 32a8 8 0 0 1 16 0" stroke="#ffd166" />
      <path d="M9 32a23 23 0 0 0 46 0" stroke="#4cc9f0" />
      <path d="M16.5 32a15.5 15.5 0 0 0 31 0" stroke="#7b61ff" />
      <path d="M24 32a8 8 0 0 0 16 0" stroke="#c77dff" />
    </g>
  </svg>
);

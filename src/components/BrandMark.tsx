type BrandMarkProps = {
  size?: number;
};

export function BrandMark({ size = 38 }: BrandMarkProps) {
  return <img className="brand-mark" src="/intercom.svg" width={size} height={size} alt="" />;
}

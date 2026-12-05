import type React from "react";
import { forwardRef } from "react";
import HermesSVG from "./Hermes";

export const HermesIcon = forwardRef<
  SVGSVGElement,
  React.PropsWithChildren<{}>
>((props, ref) => {
  return <HermesSVG ref={ref} {...props} />;
});

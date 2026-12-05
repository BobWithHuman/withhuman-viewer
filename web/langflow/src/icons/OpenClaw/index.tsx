import type React from "react";
import { forwardRef } from "react";
import OpenClawSVG from "./OpenClaw";

export const OpenClawIcon = forwardRef<
  SVGSVGElement,
  React.PropsWithChildren<{}>
>((props, ref) => {
  return <OpenClawSVG ref={ref} {...props} />;
});

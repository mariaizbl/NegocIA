import React from "react";

interface NegocIALogoProps {
  size?: number;
}

/**
 * Marca NegocIA: símbolo "N" (quadrado, fundo transparente).
 * `size` é o lado do quadrado em pixels.
 */
export const NegocIALogo: React.FC<NegocIALogoProps> = ({ size = 22 }) => (
  <img
    className="negocia-mascote"
    src="/negocia-symbol.svg"
    width={size}
    height={size}
    alt="NegocIA"
    draggable={false}
    style={{ width: size, height: size, objectFit: "contain" }}
  />
);

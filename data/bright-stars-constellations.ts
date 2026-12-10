/**
 * Curated Bright Star Catalog (J2000, Yale BSC5 / Hipparcos) & IAU Constellations
 *
 * Covers the brightest naked-eye stars across both Northern and Southern hemispheres
 * down to ~magnitude 3.5 (plus essential asterism stars for complete constellation figures),
 * along with accurate B-V spectral color indices and Galactic Plane (Milky Way) coordinates.
 */

export interface BrightStar {
  /** Short unique catalog key (e.g. 'AlpCMa', 'AlpUMi') */
  id: string;
  /** Proper name when widely used, or Bayer designation */
  name: string;
  /** Bayer / Flamsteed label */
  bayer: string;
  /** 3-letter IAU constellation abbreviation */
  con: string;
  /** Right Ascension in decimal hours (J2000, 0..24) */
  ra: number;
  /** Declination in decimal degrees (J2000, -90..+90) */
  dec: number;
  /** Visual apparent magnitude (V) */
  mag: number;
  /** B-V color index (negative = blue-white O/B, ~0 = white A, ~0.6 = yellow G, >1.2 = orange-red K/M) */
  bv: number;
}

export interface ConstellationFigure {
  /** 3-letter IAU abbreviation */
  abbr: string;
  /** Full English / Latin name */
  name: string;
  /** Pairs of BrightStar IDs forming stick-figure lines */
  lines: ReadonlyArray<readonly [string, string]>;
  /** Label anchor in J2000 RA (hours) and Dec (degrees) */
  labelRa: number;
  labelDec: number;
}

/**
 * Convert a star's B-V color index to a realistic visual hex tint.
 * Uses Ballesteros' formula / blackbody chromaticity approximation tuned for dark-sky legibility.
 */
export function bvToStarColor(bv: number): string {
  const clamped = Math.max(-0.4, Math.min(2.0, bv));
  if (clamped < -0.15) return '#9db8ff'; // Hot blue O/B (Rigel, Spica)
  if (clamped < 0.05) return '#cad8ff';  // Blue-white B/A (Sirius, Vega)
  if (clamped < 0.30) return '#eef3ff';  // Pure white A/F (Altair, Deneb)
  if (clamped < 0.60) return '#fff7e2';  // Yellow-white F (Procyon, Polaris)
  if (clamped < 0.90) return '#ffe7b3';  // Warm yellow G (Capella, Alpha Cen)
  if (clamped < 1.35) return '#ffc987';  // Orange K (Arcturus, Pollux)
  return '#ff9e68';                       // Red-orange M/K giant (Betelgeuse, Antares, Aldebaran)
}

/**
 * Curated bright star dataset (J2000 epoch).
 */
export const BRIGHT_STARS: readonly BrightStar[] = [
  // Ursa Minor (Little Dipper)
  { id: 'AlpUMi', name: 'Polaris', bayer: 'α UMi', con: 'UMi', ra: 2.5303, dec: 89.2641, mag: 1.98, bv: 0.60 },
  { id: 'DelUMi', name: 'Yildun', bayer: 'δ UMi', con: 'UMi', ra: 17.537, dec: 86.586, mag: 4.35, bv: 0.02 },
  { id: 'EpsUMi', name: 'Epsilon UMi', bayer: 'ε UMi', con: 'UMi', ra: 16.766, dec: 82.037, mag: 4.21, bv: 0.90 },
  { id: 'ZetUMi', name: 'Alifa al Farkadain', bayer: 'ζ UMi', con: 'UMi', ra: 15.734, dec: 77.794, mag: 4.29, bv: 0.04 },
  { id: 'EtaUMi', name: 'Anwar al Farkadain', bayer: 'η UMi', con: 'UMi', ra: 16.292, dec: 75.755, mag: 4.95, bv: 0.37 },
  { id: 'GamUMi', name: 'Pherkad', bayer: 'γ UMi', con: 'UMi', ra: 15.345, dec: 71.834, mag: 3.00, bv: 0.06 },
  { id: 'BetUMi', name: 'Kochab', bayer: 'β UMi', con: 'UMi', ra: 14.845, dec: 74.156, mag: 2.07, bv: 1.47 },

  // Ursa Major (Big Dipper + Bear)
  { id: 'AlpUMa', name: 'Dubhe', bayer: 'α UMa', con: 'UMa', ra: 11.0621, dec: 61.7510, mag: 1.79, bv: 1.07 },
  { id: 'BetUMa', name: 'Merak', bayer: 'β UMa', con: 'UMa', ra: 11.0307, dec: 56.3824, mag: 2.37, bv: -0.02 },
  { id: 'GamUMa', name: 'Phecda', bayer: 'γ UMa', con: 'UMa', ra: 11.8972, dec: 53.6948, mag: 2.44, bv: 0.00 },
  { id: 'DelUMa', name: 'Megrez', bayer: 'δ UMa', con: 'UMa', ra: 12.2570, dec: 57.0326, mag: 3.31, bv: 0.08 },
  { id: 'EpsUMa', name: 'Alioth', bayer: 'ε UMa', con: 'UMa', ra: 12.9005, dec: 55.9598, mag: 1.77, bv: -0.02 },
  { id: 'ZetUMa', name: 'Mizar', bayer: 'ζ UMa', con: 'UMa', ra: 13.3988, dec: 54.9254, mag: 2.23, bv: 0.02 },
  { id: 'EtaUMa', name: 'Alkaid', bayer: 'η UMa', con: 'UMa', ra: 13.7923, dec: 49.3133, mag: 1.86, bv: -0.19 },
  { id: 'OmiUMa', name: 'Muscida', bayer: 'ο UMa', con: 'UMa', ra: 8.504, dec: 60.718, mag: 3.35, bv: 0.84 },
  { id: 'TheUMa', name: 'Theta UMa', bayer: 'θ UMa', con: 'UMa', ra: 9.548, dec: 51.677, mag: 3.17, bv: 0.46 },
  { id: 'IotUMa', name: 'Talitha', bayer: 'ι UMa', con: 'UMa', ra: 8.987, dec: 48.042, mag: 3.12, bv: 0.19 },
  { id: 'PsiUMa', name: 'Psi UMa', bayer: 'ψ UMa', con: 'UMa', ra: 11.161, dec: 44.498, mag: 3.01, bv: 1.14 },
  { id: 'MuUMa', name: 'Tania Australis', bayer: 'μ UMa', con: 'UMa', ra: 10.372, dec: 41.499, mag: 3.06, bv: 1.59 },

  // Cassiopeia
  { id: 'BetCas', name: 'Caph', bayer: 'β Cas', con: 'Cas', ra: 0.1530, dec: 59.1498, mag: 2.27, bv: 0.34 },
  { id: 'AlpCas', name: 'Schedar', bayer: 'α Cas', con: 'Cas', ra: 0.6751, dec: 56.5373, mag: 2.24, bv: 1.17 },
  { id: 'GamCas', name: 'Navi', bayer: 'γ Cas', con: 'Cas', ra: 0.9451, dec: 60.7167, mag: 2.15, bv: -0.15 },
  { id: 'DelCas', name: 'Ruchbah', bayer: 'δ Cas', con: 'Cas', ra: 1.4303, dec: 60.2353, mag: 2.68, bv: 0.13 },
  { id: 'EpsCas', name: 'Segin', bayer: 'ε Cas', con: 'Cas', ra: 1.9066, dec: 63.6701, mag: 3.35, bv: -0.15 },

  // Cepheus
  { id: 'AlpCep', name: 'Alderamin', bayer: 'α Cep', con: 'Cep', ra: 21.3096, dec: 62.5856, mag: 2.45, bv: 0.22 },
  { id: 'BetCep', name: 'Alfirk', bayer: 'β Cep', con: 'Cep', ra: 21.4777, dec: 70.5607, mag: 3.23, bv: -0.22 },
  { id: 'GamCep', name: 'Errai', bayer: 'γ Cep', con: 'Cep', ra: 23.6562, dec: 77.6323, mag: 3.21, bv: 1.03 },
  { id: 'IotCep', name: 'Iota Cep', bayer: 'ι Cep', con: 'Cep', ra: 22.828, dec: 66.200, mag: 3.51, bv: 1.05 },
  { id: 'ZetCep', name: 'Zeta Cep', bayer: 'ζ Cep', con: 'Cep', ra: 22.181, dec: 58.201, mag: 3.35, bv: 1.57 },

  // Draco
  { id: 'GamDra', name: 'Eltanin', bayer: 'γ Dra', con: 'Dra', ra: 17.9434, dec: 51.4889, mag: 2.24, bv: 1.52 },
  { id: 'BetDra', name: 'Rastaban', bayer: 'β Dra', con: 'Dra', ra: 17.5072, dec: 52.3014, mag: 2.79, bv: 0.98 },
  { id: 'XiDra', name: 'Grumium', bayer: 'ξ Dra', con: 'Dra', ra: 17.892, dec: 56.873, mag: 3.73, bv: 1.18 },
  { id: 'NuDra', name: 'Kuma', bayer: 'ν Dra', con: 'Dra', ra: 17.537, dec: 55.184, mag: 4.10, bv: 0.25 },
  { id: 'ZetDra', name: 'Aldhibah', bayer: 'ζ Dra', con: 'Dra', ra: 17.146, dec: 65.715, mag: 3.17, bv: -0.12 },
  { id: 'EtaDra', name: 'Athebyne', bayer: 'η Dra', con: 'Dra', ra: 16.399, dec: 61.514, mag: 2.73, bv: 0.91 },
  { id: 'TheDra', name: 'Theta Dra', bayer: 'θ Dra', con: 'Dra', ra: 16.031, dec: 58.565, mag: 4.01, bv: 0.53 },
  { id: 'IotDra', name: 'Edasich', bayer: 'ι Dra', con: 'Dra', ra: 15.415, dec: 58.966, mag: 3.29, bv: 1.17 },
  { id: 'AlpDra', name: 'Thuban', bayer: 'α Dra', con: 'Dra', ra: 14.073, dec: 64.376, mag: 3.65, bv: -0.05 },
  { id: 'KapDra', name: 'Kappa Dra', bayer: 'κ Dra', con: 'Dra', ra: 12.558, dec: 69.788, mag: 3.85, bv: -0.14 },
  { id: 'LamDra', name: 'Giausar', bayer: 'λ Dra', con: 'Dra', ra: 11.523, dec: 69.331, mag: 3.82, bv: 1.62 },

  // Orion
  { id: 'AlpOri', name: 'Betelgeuse', bayer: 'α Ori', con: 'Ori', ra: 5.9195, dec: 7.4071, mag: 0.45, bv: 1.85 },
  { id: 'BetOri', name: 'Rigel', bayer: 'β Ori', con: 'Ori', ra: 5.2423, dec: -8.2016, mag: 0.18, bv: -0.03 },
  { id: 'GamOri', name: 'Bellatrix', bayer: 'γ Ori', con: 'Ori', ra: 5.4189, dec: 6.3497, mag: 1.64, bv: -0.22 },
  { id: 'DelOri', name: 'Mintaka', bayer: 'δ Ori', con: 'Ori', ra: 5.5334, dec: -0.2991, mag: 2.25, bv: -0.22 },
  { id: 'EpsOri', name: 'Alnilam', bayer: 'ε Ori', con: 'Ori', ra: 5.6036, dec: -1.2019, mag: 1.69, bv: -0.18 },
  { id: 'ZetOri', name: 'Alnitak', bayer: 'ζ Ori', con: 'Ori', ra: 5.6793, dec: -1.9426, mag: 1.74, bv: -0.21 },
  { id: 'KapOri', name: 'Saiph', bayer: 'κ Ori', con: 'Ori', ra: 5.7959, dec: -9.6696, mag: 2.07, bv: -0.17 },
  { id: 'LamOri', name: 'Meissa', bayer: 'λ Ori', con: 'Ori', ra: 5.5856, dec: 9.9342, mag: 3.39, bv: -0.18 },

  // Canis Major
  { id: 'AlpCMa', name: 'Sirius', bayer: 'α CMa', con: 'CMa', ra: 6.7525, dec: -16.7161, mag: -1.46, bv: 0.00 },
  { id: 'BetCMa', name: 'Mirzam', bayer: 'β CMa', con: 'CMa', ra: 6.3783, dec: -17.9559, mag: 1.98, bv: -0.23 },
  { id: 'EpsCMa', name: 'Adhara', bayer: 'ε CMa', con: 'CMa', ra: 6.9771, dec: -28.9721, mag: 1.50, bv: -0.21 },
  { id: 'DelCMa', name: 'Wezen', bayer: 'δ CMa', con: 'CMa', ra: 7.1399, dec: -26.3932, mag: 1.83, bv: 0.67 },
  { id: 'EtaCMa', name: 'Aludra', bayer: 'η CMa', con: 'CMa', ra: 7.4016, dec: -29.3031, mag: 2.45, bv: -0.08 },
  { id: 'ZetCMa', name: 'Furud', bayer: 'ζ CMa', con: 'CMa', ra: 6.338, dec: -30.063, mag: 3.02, bv: -0.19 },

  // Canis Minor
  { id: 'AlpCMi', name: 'Procyon', bayer: 'α CMi', con: 'CMi', ra: 7.6550, dec: 5.2250, mag: 0.40, bv: 0.42 },
  { id: 'BetCMi', name: 'Gomeisa', bayer: 'β CMi', con: 'CMi', ra: 7.4525, dec: 8.2893, mag: 2.89, bv: -0.09 },

  // Taurus
  { id: 'AlpTau', name: 'Aldebaran', bayer: 'α Tau', con: 'Tau', ra: 4.5987, dec: 16.5093, mag: 0.87, bv: 1.54 },
  { id: 'BetTau', name: 'Elnath', bayer: 'β Tau', con: 'Tau', ra: 5.4382, dec: 28.6075, mag: 1.65, bv: -0.13 },
  { id: 'ZetTau', name: 'Tianguan', bayer: 'ζ Tau', con: 'Tau', ra: 5.6274, dec: 21.1425, mag: 2.97, bv: -0.19 },
  { id: 'GamTau', name: 'Prima Hyadum', bayer: 'γ Tau', con: 'Tau', ra: 4.3299, dec: 15.6276, mag: 3.65, bv: 0.99 },
  { id: 'EpsTau', name: 'Ain', bayer: 'ε Tau', con: 'Tau', ra: 4.4769, dec: 19.1804, mag: 3.53, bv: 1.01 },
  { id: 'EtaTau', name: 'Alcyone', bayer: 'η Tau', con: 'Tau', ra: 3.7914, dec: 24.1051, mag: 2.87, bv: -0.09 },
  { id: 'LamTau', name: 'Lambda Tau', bayer: 'λ Tau', con: 'Tau', ra: 4.011, dec: 12.490, mag: 3.47, bv: -0.12 },

  // Gemini
  { id: 'BetGem', name: 'Pollux', bayer: 'β Gem', con: 'Gem', ra: 7.7553, dec: 28.0262, mag: 1.16, bv: 1.00 },
  { id: 'AlpGem', name: 'Castor', bayer: 'α Gem', con: 'Gem', ra: 7.5767, dec: 31.8883, mag: 1.58, bv: 0.03 },
  { id: 'GamGem', name: 'Alhena', bayer: 'γ Gem', con: 'Gem', ra: 6.6285, dec: 16.3993, mag: 1.93, bv: 0.00 },
  { id: 'MuGem', name: 'Tejat', bayer: 'μ Gem', con: 'Gem', ra: 6.3827, dec: 22.5136, mag: 2.87, bv: 1.64 },
  { id: 'EpsGem', name: 'Mebsuta', bayer: 'ε Gem', con: 'Gem', ra: 6.7322, dec: 25.1311, mag: 3.06, bv: 1.40 },
  { id: 'DelGem', name: 'Wasat', bayer: 'δ Gem', con: 'Gem', ra: 7.335, dec: 21.982, mag: 3.50, bv: 0.34 },
  { id: 'ZetGem', name: 'Mekbuda', bayer: 'ζ Gem', con: 'Gem', ra: 7.068, dec: 20.570, mag: 3.79, bv: 0.80 },

  // Auriga
  { id: 'AlpAur', name: 'Capella', bayer: 'α Aur', con: 'Aur', ra: 5.2782, dec: 45.9980, mag: 0.08, bv: 0.80 },
  { id: 'BetAur', name: 'Menkalinan', bayer: 'β Aur', con: 'Aur', ra: 5.9921, dec: 44.9474, mag: 1.90, bv: 0.03 },
  { id: 'TheAur', name: 'Mahasim', bayer: 'θ Aur', con: 'Aur', ra: 5.9953, dec: 37.2126, mag: 2.65, bv: -0.08 },
  { id: 'IotAur', name: 'Hassaleh', bayer: 'ι Aur', con: 'Aur', ra: 4.9499, dec: 33.1661, mag: 2.69, bv: 1.53 },

  // Perseus
  { id: 'AlpPer', name: 'Mirfak', bayer: 'α Per', con: 'Per', ra: 3.4054, dec: 49.8612, mag: 1.79, bv: 0.48 },
  { id: 'BetPer', name: 'Algol', bayer: 'β Per', con: 'Per', ra: 3.1361, dec: 40.9556, mag: 2.09, bv: -0.05 },
  { id: 'GamPer', name: 'Gamma Per', bayer: 'γ Per', con: 'Per', ra: 3.080, dec: 53.506, mag: 2.91, bv: 0.70 },
  { id: 'DelPer', name: 'Delta Per', bayer: 'δ Per', con: 'Per', ra: 3.715, dec: 47.788, mag: 3.01, bv: -0.13 },
  { id: 'EpsPer', name: 'Epsilon Per', bayer: 'ε Per', con: 'Per', ra: 3.964, dec: 40.010, mag: 2.90, bv: -0.18 },
  { id: 'ZetPer', name: 'Zeta Per', bayer: 'ζ Per', con: 'Per', ra: 3.902, dec: 31.884, mag: 2.84, bv: 0.12 },
  { id: 'EtaPer', name: 'Miram', bayer: 'η Per', con: 'Per', ra: 2.845, dec: 55.895, mag: 3.77, bv: 1.69 },

  // Andromeda
  { id: 'AlpAnd', name: 'Alpheratz', bayer: 'α And', con: 'And', ra: 0.1398, dec: 29.0904, mag: 2.07, bv: -0.11 },
  { id: 'BetAnd', name: 'Mirach', bayer: 'β And', con: 'And', ra: 1.1622, dec: 35.6206, mag: 2.07, bv: 1.58 },
  { id: 'GamAnd', name: 'Almach', bayer: 'γ And', con: 'And', ra: 2.0650, dec: 42.3297, mag: 2.10, bv: 1.21 },
  { id: 'DelAnd', name: 'Delta And', bayer: 'δ And', con: 'And', ra: 0.655, dec: 30.861, mag: 3.27, bv: 1.28 },

  // Pegasus
  { id: 'EpsPeg', name: 'Enif', bayer: 'ε Peg', con: 'Peg', ra: 21.7364, dec: 9.8750, mag: 2.38, bv: 1.52 },
  { id: 'BetPeg', name: 'Scheat', bayer: 'β Peg', con: 'Peg', ra: 23.0629, dec: 28.0828, mag: 2.44, bv: 1.67 },
  { id: 'AlpPeg', name: 'Markab', bayer: 'α Peg', con: 'Peg', ra: 23.0793, dec: 15.2053, mag: 2.49, bv: -0.04 },
  { id: 'GamPeg', name: 'Algenib', bayer: 'γ Peg', con: 'Peg', ra: 0.2206, dec: 15.1836, mag: 2.83, bv: -0.23 },
  { id: 'ZetPeg', name: 'Homam', bayer: 'ζ Peg', con: 'Peg', ra: 22.691, dec: 10.831, mag: 3.41, bv: -0.09 },
  { id: 'EtaPeg', name: 'Matar', bayer: 'η Peg', con: 'Peg', ra: 22.717, dec: 30.221, mag: 2.93, bv: 0.86 },

  // Cygnus (Northern Cross)
  { id: 'AlpCyg', name: 'Deneb', bayer: 'α Cyg', con: 'Cyg', ra: 20.6905, dec: 45.2803, mag: 1.25, bv: 0.09 },
  { id: 'GamCyg', name: 'Sadr', bayer: 'γ Cyg', con: 'Cyg', ra: 20.3705, dec: 40.2567, mag: 2.23, bv: 0.68 },
  { id: 'EpsCyg', name: 'Aljanah', bayer: 'ε Cyg', con: 'Cyg', ra: 20.7702, dec: 33.9703, mag: 2.48, bv: 1.03 },
  { id: 'DelCyg', name: 'Fawaris', bayer: 'δ Cyg', con: 'Cyg', ra: 19.7496, dec: 45.1308, mag: 2.86, bv: -0.03 },
  { id: 'BetCyg', name: 'Albireo', bayer: 'β Cyg', con: 'Cyg', ra: 19.5120, dec: 27.9597, mag: 3.05, bv: 1.13 },
  { id: 'ZetCyg', name: 'Zeta Cyg', bayer: 'ζ Cyg', con: 'Cyg', ra: 21.216, dec: 30.227, mag: 3.21, bv: 0.99 },

  // Lyra
  { id: 'AlpLyr', name: 'Vega', bayer: 'α Lyr', con: 'Lyr', ra: 18.6156, dec: 38.7837, mag: 0.03, bv: 0.00 },
  { id: 'GamLyr', name: 'Sulafat', bayer: 'γ Lyr', con: 'Lyr', ra: 18.982, dec: 32.690, mag: 3.25, bv: -0.05 },
  { id: 'BetLyr', name: 'Sheliak', bayer: 'β Lyr', con: 'Lyr', ra: 18.835, dec: 33.363, mag: 3.52, bv: 0.00 },
  { id: 'ZetLyr', name: 'Zeta Lyr', bayer: 'ζ Lyr', con: 'Lyr', ra: 18.746, dec: 37.605, mag: 4.34, bv: 0.19 },
  { id: 'DelLyr', name: 'Delta Lyr', bayer: 'δ Lyr', con: 'Lyr', ra: 18.908, dec: 36.968, mag: 4.22, bv: 1.67 },

  // Aquila
  { id: 'AlpAql', name: 'Altair', bayer: 'α Aql', con: 'Aql', ra: 19.8464, dec: 8.8683, mag: 0.76, bv: 0.22 },
  { id: 'GamAql', name: 'Tarazed', bayer: 'γ Aql', con: 'Aql', ra: 19.7710, dec: 10.6133, mag: 2.72, bv: 1.52 },
  { id: 'BetAql', name: 'Alshain', bayer: 'β Aql', con: 'Aql', ra: 19.9219, dec: 6.4068, mag: 3.71, bv: 0.86 },
  { id: 'ZetAql', name: 'Okab', bayer: 'ζ Aql', con: 'Aql', ra: 19.090, dec: 13.863, mag: 2.99, bv: 0.01 },
  { id: 'DelAql', name: 'Delta Aql', bayer: 'δ Aql', con: 'Aql', ra: 19.425, dec: 3.115, mag: 3.36, bv: 0.32 },
  { id: 'LamAql', name: 'Lambda Aql', bayer: 'λ Aql', con: 'Aql', ra: 19.104, dec: -4.883, mag: 3.43, bv: -0.09 },
  { id: 'TheAql', name: 'Theta Aql', bayer: 'θ Aql', con: 'Aql', ra: 20.188, dec: -0.821, mag: 3.24, bv: -0.07 },

  // Leo
  { id: 'AlpLeo', name: 'Regulus', bayer: 'α Leo', con: 'Leo', ra: 10.1395, dec: 11.9672, mag: 1.36, bv: -0.11 },
  { id: 'GamLeo', name: 'Algieba', bayer: 'γ Leo', con: 'Leo', ra: 10.3329, dec: 19.8415, mag: 2.01, bv: 1.15 },
  { id: 'BetLeo', name: 'Denebola', bayer: 'β Leo', con: 'Leo', ra: 11.8177, dec: 14.5721, mag: 2.14, bv: 0.09 },
  { id: 'DelLeo', name: 'Zosma', bayer: 'δ Leo', con: 'Leo', ra: 11.2351, dec: 20.5237, mag: 2.56, bv: 0.12 },
  { id: 'EpsLeo', name: 'Algenubi', bayer: 'ε Leo', con: 'Leo', ra: 9.7642, dec: 23.7743, mag: 2.97, bv: 0.80 },
  { id: 'TheLeo', name: 'Chertan', bayer: 'θ Leo', con: 'Leo', ra: 11.237, dec: 15.430, mag: 3.32, bv: -0.01 },
  { id: 'ZetLeo', name: 'Adhafera', bayer: 'ζ Leo', con: 'Leo', ra: 10.278, dec: 23.417, mag: 3.43, bv: 0.31 },
  { id: 'EtaLeo', name: 'Eta Leo', bayer: 'η Leo', con: 'Leo', ra: 10.122, dec: 16.763, mag: 3.48, bv: -0.03 },
  { id: 'MuLeo', name: 'Rasalas', bayer: 'μ Leo', con: 'Leo', ra: 9.879, dec: 26.007, mag: 3.88, bv: 1.22 },

  // Bootes
  { id: 'AlpBoo', name: 'Arcturus', bayer: 'α Boo', con: 'Boo', ra: 14.2610, dec: 19.1824, mag: -0.05, bv: 1.23 },
  { id: 'EpsBoo', name: 'Izar', bayer: 'ε Boo', con: 'Boo', ra: 14.7498, dec: 27.0742, mag: 2.35, bv: 0.97 },
  { id: 'EtaBoo', name: 'Muphrid', bayer: 'η Boo', con: 'Boo', ra: 13.9114, dec: 18.3977, mag: 2.68, bv: 0.58 },
  { id: 'GamBoo', name: 'Seginus', bayer: 'γ Boo', con: 'Boo', ra: 14.5346, dec: 38.3083, mag: 3.04, bv: 0.19 },
  { id: 'DelBoo', name: 'Delta Boo', bayer: 'δ Boo', con: 'Boo', ra: 15.258, dec: 33.315, mag: 3.46, bv: 0.95 },
  { id: 'BetBoo', name: 'Nekkar', bayer: 'β Boo', con: 'Boo', ra: 15.032, dec: 40.391, mag: 3.49, bv: 0.96 },
  { id: 'RhoBoo', name: 'Rho Boo', bayer: 'ρ Boo', con: 'Boo', ra: 14.531, dec: 30.371, mag: 3.57, bv: 1.30 },

  // Corona Borealis
  { id: 'AlpCrB', name: 'Alphecca', bayer: 'α CrB', con: 'CrB', ra: 15.5781, dec: 26.7147, mag: 2.22, bv: -0.02 },
  { id: 'BetCrB', name: 'Nusakan', bayer: 'β CrB', con: 'CrB', ra: 15.464, dec: 29.106, mag: 3.66, bv: 0.28 },
  { id: 'GamCrB', name: 'Gamma CrB', bayer: 'γ CrB', con: 'CrB', ra: 15.712, dec: 26.296, mag: 3.81, bv: -0.01 },
  { id: 'TheCrB', name: 'Theta CrB', bayer: 'θ CrB', con: 'CrB', ra: 15.549, dec: 31.359, mag: 4.14, bv: -0.13 },
  { id: 'EpsCrB', name: 'Epsilon CrB', bayer: 'ε CrB', con: 'CrB', ra: 15.960, dec: 26.878, mag: 4.14, bv: 1.23 },

  // Hercules (Keystone + Limbs)
  { id: 'BetHer', name: 'Kornephoros', bayer: 'β Her', con: 'Her', ra: 16.5037, dec: 21.4896, mag: 2.78, bv: 0.94 },
  { id: 'ZetHer', name: 'Zeta Her', bayer: 'ζ Her', con: 'Her', ra: 16.6881, dec: 31.6027, mag: 2.81, bv: 0.65 },
  { id: 'AlpHer', name: 'Rasalgethi', bayer: 'α Her', con: 'Her', ra: 17.244, dec: 14.390, mag: 3.08, bv: 1.44 },
  { id: 'DelHer', name: 'Sarin', bayer: 'δ Her', con: 'Her', ra: 17.251, dec: 24.839, mag: 3.12, bv: 0.08 },
  { id: 'PiHer', name: 'Pi Her', bayer: 'π Her', con: 'Her', ra: 17.251, dec: 36.809, mag: 3.16, bv: 1.44 },
  { id: 'EtaHer', name: 'Eta Her', bayer: 'η Her', con: 'Her', ra: 16.715, dec: 38.922, mag: 3.48, bv: 0.92 },
  { id: 'EpsHer', name: 'Epsilon Her', bayer: 'ε Her', con: 'Her', ra: 17.005, dec: 30.926, mag: 3.91, bv: -0.01 },

  // Virgo
  { id: 'AlpVir', name: 'Spica', bayer: 'α Vir', con: 'Vir', ra: 13.4199, dec: -11.1613, mag: 0.98, bv: -0.23 },
  { id: 'GamVir', name: 'Porrima', bayer: 'γ Vir', con: 'Vir', ra: 12.6943, dec: -1.4494, mag: 2.74, bv: 0.36 },
  { id: 'EpsVir', name: 'Vindemiatrix', bayer: 'ε Vir', con: 'Vir', ra: 13.0363, dec: 10.9592, mag: 2.85, bv: 0.94 },
  { id: 'ZetVir', name: 'Heze', bayer: 'ζ Vir', con: 'Vir', ra: 13.578, dec: -0.596, mag: 3.38, bv: 0.11 },
  { id: 'DelVir', name: 'Minelauva', bayer: 'δ Vir', con: 'Vir', ra: 12.927, dec: 3.397, mag: 3.39, bv: 1.58 },
  { id: 'BetVir', name: 'Zavijava', bayer: 'β Vir', con: 'Vir', ra: 11.845, dec: 1.765, mag: 3.59, bv: 0.55 },
  { id: 'EtaVir', name: 'Zaniah', bayer: 'η Vir', con: 'Vir', ra: 12.332, dec: -0.667, mag: 3.89, bv: 0.02 },

  // Libra
  { id: 'BetLib', name: 'Zubeneschamali', bayer: 'β Lib', con: 'Lib', ra: 15.2834, dec: -9.3829, mag: 2.61, bv: -0.11 },
  { id: 'AlpLib', name: 'Zubenelgenubi', bayer: 'α Lib', con: 'Lib', ra: 14.8480, dec: -16.0418, mag: 2.75, bv: 0.15 },
  { id: 'SigLib', name: 'Brachium', bayer: 'σ Lib', con: 'Lib', ra: 15.068, dec: -25.282, mag: 3.25, bv: 1.70 },
  { id: 'GamLib', name: 'Zubenelhakrabi', bayer: 'γ Lib', con: 'Lib', ra: 15.592, dec: -14.790, mag: 3.91, bv: 1.01 },

  // Scorpius
  { id: 'AlpSco', name: 'Antares', bayer: 'α Sco', con: 'Sco', ra: 16.4901, dec: -26.4320, mag: 1.06, bv: 1.83 },
  { id: 'LamSco', name: 'Shaula', bayer: 'λ Sco', con: 'Sco', ra: 17.5601, dec: -37.1038, mag: 1.62, bv: -0.22 },
  { id: 'TheSco', name: 'Sargas', bayer: 'θ Sco', con: 'Sco', ra: 17.6219, dec: -42.9978, mag: 1.86, bv: 0.40 },
  { id: 'DelSco', name: 'Dschubba', bayer: 'δ Sco', con: 'Sco', ra: 16.0056, dec: -22.6217, mag: 2.29, bv: -0.12 },
  { id: 'EpsSco', name: 'Larawag', bayer: 'ε Sco', con: 'Sco', ra: 16.8361, dec: -34.2932, mag: 2.29, bv: 1.15 },
  { id: 'KapSco', name: 'Girtab', bayer: 'κ Sco', con: 'Sco', ra: 17.7081, dec: -39.0300, mag: 2.39, bv: -0.22 },
  { id: 'BetSco', name: 'Acrab', bayer: 'β Sco', con: 'Sco', ra: 16.0906, dec: -19.8055, mag: 2.56, bv: -0.07 },
  { id: 'UpsSco', name: 'Lesath', bayer: 'υ Sco', con: 'Sco', ra: 17.513, dec: -37.296, mag: 2.70, bv: -0.22 },
  { id: 'TauSco', name: 'Paikauhale', bayer: 'τ Sco', con: 'Sco', ra: 16.598, dec: -28.216, mag: 2.82, bv: -0.25 },
  { id: 'PiSco', name: 'Fang', bayer: 'π Sco', con: 'Sco', ra: 15.981, dec: -26.114, mag: 2.89, bv: -0.19 },
  { id: 'SigSco', name: 'Alniyat', bayer: 'σ Sco', con: 'Sco', ra: 16.353, dec: -25.593, mag: 2.90, bv: 0.13 },
  { id: 'IotSco', name: 'Iota1 Sco', bayer: 'ι1 Sco', con: 'Sco', ra: 17.793, dec: -40.127, mag: 2.99, bv: 0.51 },
  { id: 'MuSco', name: 'Xamidimura', bayer: 'μ1 Sco', con: 'Sco', ra: 16.865, dec: -38.047, mag: 3.00, bv: -0.20 },
  { id: 'ZetSco', name: 'Zeta2 Sco', bayer: 'ζ2 Sco', con: 'Sco', ra: 16.909, dec: -42.361, mag: 3.62, bv: 1.36 },
  { id: 'EtaSco', name: 'Eta Sco', bayer: 'η Sco', con: 'Sco', ra: 17.203, dec: -43.239, mag: 3.32, bv: 0.41 },

  // Sagittarius (Teapot)
  { id: 'EpsSgr', name: 'Kaus Australis', bayer: 'ε Sgr', con: 'Sgr', ra: 18.4029, dec: -34.3846, mag: 1.79, bv: -0.03 },
  { id: 'SigSgr', name: 'Nunki', bayer: 'σ Sgr', con: 'Sgr', ra: 18.9211, dec: -26.2967, mag: 2.05, bv: -0.22 },
  { id: 'ZetSgr', name: 'Ascella', bayer: 'ζ Sgr', con: 'Sgr', ra: 19.0435, dec: -29.8801, mag: 2.60, bv: 0.08 },
  { id: 'DelSgr', name: 'Kaus Media', bayer: 'δ Sgr', con: 'Sgr', ra: 18.3499, dec: -29.8281, mag: 2.72, bv: 1.38 },
  { id: 'LamSgr', name: 'Kaus Borealis', bayer: 'λ Sgr', con: 'Sgr', ra: 18.466, dec: -25.422, mag: 2.82, bv: 1.04 },
  { id: 'GamSgr', name: 'Alnasl', bayer: 'γ Sgr', con: 'Sgr', ra: 18.097, dec: -30.424, mag: 2.98, bv: 1.00 },
  { id: 'PhiSgr', name: 'Phi Sgr', bayer: 'φ Sgr', con: 'Sgr', ra: 18.761, dec: -26.991, mag: 3.17, bv: -0.11 },
  { id: 'TauSgr', name: 'Tau Sgr', bayer: 'τ Sgr', con: 'Sgr', ra: 19.115, dec: -27.670, mag: 3.32, bv: 1.19 },

  // Ophiuchus
  { id: 'AlpOph', name: 'Rasalhague', bayer: 'α Oph', con: 'Oph', ra: 17.5822, dec: 12.5600, mag: 2.08, bv: 0.15 },
  { id: 'EtaOph', name: 'Sabik', bayer: 'η Oph', con: 'Oph', ra: 17.1730, dec: -15.7249, mag: 2.43, bv: 0.06 },
  { id: 'ZetOph', name: 'Zeta Oph', bayer: 'ζ Oph', con: 'Oph', ra: 16.6194, dec: -10.5671, mag: 2.54, bv: 0.02 },
  { id: 'DelOph', name: 'Yed Prior', bayer: 'δ Oph', con: 'Oph', ra: 16.239, dec: -3.694, mag: 2.73, bv: 1.58 },
  { id: 'BetOph', name: 'Cebalrai', bayer: 'β Oph', con: 'Oph', ra: 17.725, dec: 4.567, mag: 2.76, bv: 1.16 },
  { id: 'KapOph', name: 'Kappa Oph', bayer: 'κ Oph', con: 'Oph', ra: 16.961, dec: 9.375, mag: 3.19, bv: 1.15 },

  // Aries
  { id: 'AlpAri', name: 'Hamal', bayer: 'α Ari', con: 'Ari', ra: 2.1196, dec: 23.4624, mag: 2.01, bv: 1.15 },
  { id: 'BetAri', name: 'Sheratan', bayer: 'β Ari', con: 'Ari', ra: 1.9107, dec: 20.8080, mag: 2.64, bv: 0.13 },
  { id: 'GamAri', name: 'Mesarthim', bayer: 'γ Ari', con: 'Ari', ra: 1.892, dec: 19.294, mag: 3.88, bv: -0.04 },

  // Pisces
  { id: 'EtaPsc', name: 'Alpherg', bayer: 'η Psc', con: 'Psc', ra: 1.525, dec: 15.346, mag: 3.62, bv: 0.97 },
  { id: 'GamPsc', name: 'Gamma Psc', bayer: 'γ Psc', con: 'Psc', ra: 23.286, dec: 3.282, mag: 3.70, bv: 0.92 },
  { id: 'AlpPsc', name: 'Alrescha', bayer: 'α Psc', con: 'Psc', ra: 2.034, dec: 2.764, mag: 3.82, bv: 0.02 },
  { id: 'OmePsc', name: 'Omega Psc', bayer: 'ω Psc', con: 'Psc', ra: 23.988, dec: 6.863, mag: 4.03, bv: 0.42 },

  // Aquarius
  { id: 'BetAqr', name: 'Sadalsuud', bayer: 'β Aqr', con: 'Aqr', ra: 21.526, dec: -5.571, mag: 2.90, bv: 0.83 },
  { id: 'AlpAqr', name: 'Sadalmelik', bayer: 'α Aqr', con: 'Aqr', ra: 22.096, dec: -0.320, mag: 2.95, bv: 0.98 },
  { id: 'DelAqr', name: 'Skat', bayer: 'δ Aqr', con: 'Aqr', ra: 22.911, dec: -15.821, mag: 3.27, bv: 0.05 },
  { id: 'GamAqr', name: 'Sadachbia', bayer: 'γ Aqr', con: 'Aqr', ra: 22.361, dec: -1.387, mag: 3.86, bv: -0.05 },

  // Capricornus
  { id: 'DelCap', name: 'Deneb Algedi', bayer: 'δ Cap', con: 'Cap', ra: 21.784, dec: -16.127, mag: 2.85, bv: 0.29 },
  { id: 'BetCap', name: 'Dabih', bayer: 'β Cap', con: 'Cap', ra: 20.350, dec: -14.781, mag: 3.05, bv: 0.79 },
  { id: 'AlpCap', name: 'Algedi', bayer: 'α2 Cap', con: 'Cap', ra: 20.301, dec: -12.545, mag: 3.58, bv: 0.94 },
  { id: 'ZetCap', name: 'Zeta Cap', bayer: 'ζ Cap', con: 'Cap', ra: 21.444, dec: -22.411, mag: 3.77, bv: 0.99 },
  { id: 'PsiCap', name: 'Psi Cap', bayer: 'ψ Cap', con: 'Cap', ra: 20.768, dec: -25.271, mag: 4.13, bv: 0.42 },

  // Piscis Austrinus & Cetus
  { id: 'AlpPsA', name: 'Fomalhaut', bayer: 'α PsA', con: 'PsA', ra: 22.9608, dec: -29.6222, mag: 1.16, bv: 0.09 },
  { id: 'BetCet', name: 'Diphda', bayer: 'β Cet', con: 'Cet', ra: 0.7265, dec: -17.9866, mag: 2.04, bv: 1.02 },
  { id: 'AlpCet', name: 'Menkar', bayer: 'α Cet', con: 'Cet', ra: 3.0380, dec: 4.0897, mag: 2.54, bv: 1.64 },
  { id: 'GamCet', name: 'Kaffaljidhma', bayer: 'γ Cet', con: 'Cet', ra: 2.722, dec: 3.237, mag: 3.47, bv: 0.09 },
  { id: 'TauCet', name: 'Tau Ceti', bayer: 'τ Cet', con: 'Cet', ra: 1.735, dec: -15.937, mag: 3.49, bv: 0.72 },
  { id: 'EtaCet', name: 'Deneb Algenubi', bayer: 'η Cet', con: 'Cet', ra: 1.143, dec: -10.182, mag: 3.46, bv: 1.16 },

  // Cancer
  { id: 'BetCnc', name: 'Tarf', bayer: 'β Cnc', con: 'Cnc', ra: 8.275, dec: 9.186, mag: 3.53, bv: 1.48 },
  { id: 'DelCnc', name: 'Asellus Australis', bayer: 'δ Cnc', con: 'Cnc', ra: 8.745, dec: 18.154, mag: 3.94, bv: 1.08 },
  { id: 'IotCnc', name: 'Iota Cnc', bayer: 'ι Cnc', con: 'Cnc', ra: 8.778, dec: 28.760, mag: 4.03, bv: 1.01 },
  { id: 'AlpCnc', name: 'Acubens', bayer: 'α Cnc', con: 'Cnc', ra: 8.975, dec: 11.858, mag: 4.26, bv: 0.14 },

  // Hydra
  { id: 'AlpHya', name: 'Alphard', bayer: 'α Hya', con: 'Hya', ra: 9.4598, dec: -8.6586, mag: 1.99, bv: 1.44 },
  { id: 'GamHya', name: 'Gamma Hya', bayer: 'γ Hya', con: 'Hya', ra: 13.315, dec: -23.172, mag: 2.99, bv: 0.92 },
  { id: 'ZetHya', name: 'Zeta Hya', bayer: 'ζ Hya', con: 'Hya', ra: 8.923, dec: 5.946, mag: 3.11, bv: 1.00 },
  { id: 'NuHya', name: 'Nu Hya', bayer: 'ν Hya', con: 'Hya', ra: 10.827, dec: -16.194, mag: 3.11, bv: 1.25 },
  { id: 'PiHya', name: 'Pi Hya', bayer: 'π Hya', con: 'Hya', ra: 14.106, dec: -26.682, mag: 3.25, bv: 1.12 },

  // Southern Hemisphere Crown Jewels (Crux, Centaurus, Carina, Eridanus, Vela, Puppis, Grus, Triangulum Australe, Pavo, Phoenix)
  { id: 'AlpCar', name: 'Canopus', bayer: 'α Car', con: 'Car', ra: 6.3992, dec: -52.6957, mag: -0.74, bv: 0.15 },
  { id: 'BetCar', name: 'Miaplacidus', bayer: 'β Car', con: 'Car', ra: 9.2200, dec: -69.7172, mag: 1.67, bv: 0.00 },
  { id: 'EpsCar', name: 'Avior', bayer: 'ε Car', con: 'Car', ra: 8.3752, dec: -59.5095, mag: 1.86, bv: 1.28 },
  { id: 'IotCar', name: 'Aspidiske', bayer: 'ι Car', con: 'Car', ra: 9.2848, dec: -59.2752, mag: 2.21, bv: 0.18 },
  { id: 'TheCar', name: 'Theta Car', bayer: 'θ Car', con: 'Car', ra: 10.716, dec: -64.394, mag: 2.74, bv: -0.22 },

  { id: 'AlpCen', name: 'Rigil Kentaurus', bayer: 'α Cen', con: 'Cen', ra: 14.6601, dec: -60.8340, mag: -0.27, bv: 0.71 },
  { id: 'BetCen', name: 'Hadar', bayer: 'β Cen', con: 'Cen', ra: 14.0637, dec: -60.3730, mag: 0.61, bv: -0.23 },
  { id: 'TheCen', name: 'Menkent', bayer: 'θ Cen', con: 'Cen', ra: 14.1114, dec: -36.3700, mag: 2.06, bv: 1.01 },
  { id: 'GamCen', name: 'Muhlifain', bayer: 'γ Cen', con: 'Cen', ra: 12.692, dec: -48.960, mag: 2.20, bv: -0.01 },
  { id: 'EpsCen', name: 'Epsilon Cen', bayer: 'ε Cen', con: 'Cen', ra: 13.665, dec: -53.466, mag: 2.29, bv: -0.22 },
  { id: 'EtaCen', name: 'Eta Cen', bayer: 'η Cen', con: 'Cen', ra: 14.592, dec: -42.158, mag: 2.33, bv: -0.19 },
  { id: 'ZetCen', name: 'Leepwal', bayer: 'ζ Cen', con: 'Cen', ra: 13.926, dec: -47.288, mag: 2.55, bv: -0.22 },
  { id: 'DelCen', name: 'Delta Cen', bayer: 'δ Cen', con: 'Cen', ra: 12.139, dec: -50.722, mag: 2.58, bv: -0.12 },

  // Crux (Southern Cross)
  { id: 'AlpCru', name: 'Acrux', bayer: 'α Cru', con: 'Cru', ra: 12.4433, dec: -63.0991, mag: 0.77, bv: -0.24 },
  { id: 'BetCru', name: 'Mimosa', bayer: 'β Cru', con: 'Cru', ra: 12.7953, dec: -59.6888, mag: 1.25, bv: -0.23 },
  { id: 'GamCru', name: 'Gacrux', bayer: 'γ Cru', con: 'Cru', ra: 12.5194, dec: -57.1132, mag: 1.59, bv: 1.59 },
  { id: 'DelCru', name: 'Imai', bayer: 'δ Cru', con: 'Cru', ra: 12.2524, dec: -58.7489, mag: 2.79, bv: -0.23 },

  // Eridanus
  { id: 'AlpEri', name: 'Achernar', bayer: 'α Eri', con: 'Eri', ra: 1.6286, dec: -57.2368, mag: 0.45, bv: -0.16 },
  { id: 'BetEri', name: 'Cursa', bayer: 'β Eri', con: 'Eri', ra: 5.1308, dec: -5.0864, mag: 2.78, bv: 0.13 },
  { id: 'TheEri', name: 'Acamar', bayer: 'θ Eri', con: 'Eri', ra: 2.971, dec: -40.305, mag: 2.88, bv: 0.14 },
  { id: 'GamEri', name: 'Zaurak', bayer: 'γ Eri', con: 'Eri', ra: 3.967, dec: -13.509, mag: 2.97, bv: 1.59 },

  // Vela & Puppis
  { id: 'GamVel', name: 'Regor', bayer: 'γ Vel', con: 'Vel', ra: 8.1589, dec: -47.3366, mag: 1.75, bv: -0.22 },
  { id: 'DelVel', name: 'Alsephina', bayer: 'δ Vel', con: 'Vel', ra: 8.7451, dec: -54.7088, mag: 1.93, bv: 0.04 },
  { id: 'LamVel', name: 'Suhail', bayer: 'λ Vel', con: 'Vel', ra: 9.1333, dec: -43.4326, mag: 2.23, bv: 1.66 },
  { id: 'KapVel', name: 'Markeb', bayer: 'κ Vel', con: 'Vel', ra: 9.368, dec: -55.011, mag: 2.47, bv: -0.18 },
  { id: 'ZetPup', name: 'Naos', bayer: 'ζ Pup', con: 'Pup', ra: 8.0598, dec: -40.0031, mag: 2.21, bv: -0.27 },
  { id: 'PiPup', name: 'Pi Pup', bayer: 'π Pup', con: 'Pup', ra: 7.285, dec: -37.097, mag: 2.71, bv: 1.62 },
  { id: 'RhoPup', name: 'Tureis', bayer: 'ρ Pup', con: 'Pup', ra: 8.126, dec: -24.304, mag: 2.83, bv: 0.43 },

  // Grus, Pavo, Triangulum Australe, Phoenix, Corvus, Canes Venatici
  { id: 'AlpGru', name: 'Alnair', bayer: 'α Gru', con: 'Gru', ra: 22.1372, dec: -46.9610, mag: 1.73, bv: -0.13 },
  { id: 'BetGru', name: 'Tiaki', bayer: 'β Gru', con: 'Gru', ra: 22.7112, dec: -46.8846, mag: 2.07, bv: 1.60 },
  { id: 'GamGru', name: 'Al Dhanab', bayer: 'γ Gru', con: 'Gru', ra: 21.899, dec: -37.365, mag: 3.00, bv: -0.12 },
  { id: 'AlpPav', name: 'Peacock', bayer: 'α Pav', con: 'Pav', ra: 20.4275, dec: -56.7351, mag: 1.94, bv: -0.20 },
  { id: 'AlpTrA', name: 'Atria', bayer: 'α TrA', con: 'TrA', ra: 16.8111, dec: -69.0277, mag: 1.91, bv: 1.44 },
  { id: 'BetTrA', name: 'Beta TrA', bayer: 'β TrA', con: 'TrA', ra: 15.919, dec: -63.431, mag: 2.83, bv: 0.29 },
  { id: 'GamTrA', name: 'Gamma TrA', bayer: 'γ TrA', con: 'TrA', ra: 15.315, dec: -68.679, mag: 2.87, bv: 0.00 },
  { id: 'AlpPhe', name: 'Ankaa', bayer: 'α Phe', con: 'Phe', ra: 0.4381, dec: -42.3060, mag: 2.40, bv: 1.09 },
  { id: 'AlpCVn', name: 'Cor Caroli', bayer: 'α CVn', con: 'CVn', ra: 12.9338, dec: 38.3184, mag: 2.89, bv: -0.12 },
  { id: 'GamCrv', name: 'Gienah', bayer: 'γ Crv', con: 'Crv', ra: 12.263, dec: -17.542, mag: 2.58, bv: -0.11 },
  { id: 'BetCrv', name: 'Kraz', bayer: 'β Crv', con: 'Crv', ra: 12.573, dec: -23.397, mag: 2.65, bv: 0.89 },
  { id: 'DelCrv', name: 'Algorab', bayer: 'δ Crv', con: 'Crv', ra: 12.498, dec: -16.515, mag: 2.94, bv: -0.05 },
  { id: 'EpsCrv', name: 'Minkar', bayer: 'ε Crv', con: 'Crv', ra: 12.169, dec: -22.620, mag: 3.02, bv: 1.33 },
] as const;

export const BRIGHT_STAR_BY_ID: ReadonlyMap<string, BrightStar> = new Map(
  BRIGHT_STARS.map((star) => [star.id, star]),
);

/**
 * 36 Major Northern & Southern Constellation Stick-Figure Asterisms
 */
export const CONSTELLATION_FIGURES: readonly ConstellationFigure[] = [
  {
    abbr: 'UMa',
    name: 'Ursa Major',
    labelRa: 11.9,
    labelDec: 55.2,
    lines: [
      ['AlpUMa', 'BetUMa'], ['BetUMa', 'GamUMa'], ['GamUMa', 'DelUMa'], ['DelUMa', 'AlpUMa'],
      ['DelUMa', 'EpsUMa'], ['EpsUMa', 'ZetUMa'], ['ZetUMa', 'EtaUMa'],
      ['AlpUMa', 'OmiUMa'], ['BetUMa', 'TheUMa'], ['TheUMa', 'IotUMa'], ['GamUMa', 'PsiUMa'], ['PsiUMa', 'MuUMa'],
    ],
  },
  {
    abbr: 'UMi',
    name: 'Ursa Minor',
    labelRa: 15.8,
    labelDec: 78.5,
    lines: [
      ['AlpUMi', 'DelUMi'], ['DelUMi', 'EpsUMi'], ['EpsUMi', 'ZetUMi'],
      ['ZetUMi', 'BetUMi'], ['BetUMi', 'GamUMi'], ['GamUMi', 'EtaUMi'], ['EtaUMi', 'ZetUMi'],
    ],
  },
  {
    abbr: 'Cas',
    name: 'Cassiopeia',
    labelRa: 0.95,
    labelDec: 60.0,
    lines: [
      ['BetCas', 'AlpCas'], ['AlpCas', 'GamCas'], ['GamCas', 'DelCas'], ['DelCas', 'EpsCas'],
    ],
  },
  {
    abbr: 'Cep',
    name: 'Cepheus',
    labelRa: 22.1,
    labelDec: 67.5,
    lines: [
      ['AlpCep', 'BetCep'], ['BetCep', 'GamCep'], ['GamCep', 'IotCep'], ['IotCep', 'ZetCep'], ['ZetCep', 'AlpCep'], ['BetCep', 'IotCep'],
    ],
  },
  {
    abbr: 'Dra',
    name: 'Draco',
    labelRa: 16.5,
    labelDec: 61.0,
    lines: [
      ['GamDra', 'BetDra'], ['BetDra', 'NuDra'], ['NuDra', 'XiDra'], ['XiDra', 'GamDra'],
      ['XiDra', 'ZetDra'], ['ZetDra', 'EtaDra'], ['EtaDra', 'TheDra'], ['TheDra', 'IotDra'],
      ['IotDra', 'AlpDra'], ['AlpDra', 'KapDra'], ['KapDra', 'LamDra'],
    ],
  },
  {
    abbr: 'Ori',
    name: 'Orion',
    labelRa: 5.55,
    labelDec: 1.5,
    lines: [
      ['AlpOri', 'LamOri'], ['LamOri', 'GamOri'], ['AlpOri', 'ZetOri'], ['GamOri', 'DelOri'],
      ['DelOri', 'EpsOri'], ['EpsOri', 'ZetOri'],
      ['DelOri', 'BetOri'], ['ZetOri', 'KapOri'], ['BetOri', 'KapOri'],
    ],
  },
  {
    abbr: 'CMa',
    name: 'Canis Major',
    labelRa: 6.8,
    labelDec: -23.5,
    lines: [
      ['BetCMa', 'AlpCMa'], ['AlpCMa', 'DelCMa'], ['DelCMa', 'EpsCMa'], ['DelCMa', 'EtaCMa'], ['BetCMa', 'ZetCMa'], ['ZetCMa', 'EpsCMa'],
    ],
  },
  {
    abbr: 'CMi',
    name: 'Canis Minor',
    labelRa: 7.55,
    labelDec: 6.8,
    lines: [['AlpCMi', 'BetCMi']],
  },
  {
    abbr: 'Tau',
    name: 'Taurus',
    labelRa: 4.65,
    labelDec: 18.5,
    lines: [
      ['BetTau', 'EpsTau'], ['EpsTau', 'GamTau'], ['GamTau', 'AlpTau'], ['AlpTau', 'ZetTau'],
      ['GamTau', 'LamTau'], ['EpsTau', 'EtaTau'],
    ],
  },
  {
    abbr: 'Gem',
    name: 'Gemini',
    labelRa: 7.1,
    labelDec: 24.0,
    lines: [
      ['AlpGem', 'BetGem'], ['AlpGem', 'EpsGem'], ['EpsGem', 'MuGem'],
      ['BetGem', 'DelGem'], ['DelGem', 'ZetGem'], ['ZetGem', 'GamGem'],
    ],
  },
  {
    abbr: 'Aur',
    name: 'Auriga',
    labelRa: 5.5,
    labelDec: 40.5,
    lines: [
      ['AlpAur', 'BetAur'], ['BetAur', 'TheAur'], ['TheAur', 'BetTau'], ['BetTau', 'IotAur'], ['IotAur', 'AlpAur'],
    ],
  },
  {
    abbr: 'Per',
    name: 'Perseus',
    labelRa: 3.45,
    labelDec: 45.0,
    lines: [
      ['EtaPer', 'GamPer'], ['GamPer', 'AlpPer'], ['AlpPer', 'DelPer'], ['DelPer', 'EpsPer'], ['EpsPer', 'ZetPer'],
      ['AlpPer', 'BetPer'],
    ],
  },
  {
    abbr: 'And',
    name: 'Andromeda',
    labelRa: 1.15,
    labelDec: 36.5,
    lines: [
      ['AlpAnd', 'DelAnd'], ['DelAnd', 'BetAnd'], ['BetAnd', 'GamAnd'],
    ],
  },
  {
    abbr: 'Peg',
    name: 'Pegasus',
    labelRa: 23.0,
    labelDec: 21.0,
    lines: [
      ['AlpPeg', 'BetPeg'], ['BetPeg', 'AlpAnd'], ['AlpAnd', 'GamPeg'], ['GamPeg', 'AlpPeg'],
      ['AlpPeg', 'ZetPeg'], ['ZetPeg', 'EpsPeg'], ['BetPeg', 'EtaPeg'],
    ],
  },
  {
    abbr: 'Cyg',
    name: 'Cygnus',
    labelRa: 20.35,
    labelDec: 39.5,
    lines: [
      ['AlpCyg', 'GamCyg'], ['GamCyg', 'BetCyg'], ['DelCyg', 'GamCyg'], ['GamCyg', 'EpsCyg'], ['EpsCyg', 'ZetCyg'],
    ],
  },
  {
    abbr: 'Lyr',
    name: 'Lyra',
    labelRa: 18.8,
    labelDec: 35.5,
    lines: [
      ['AlpLyr', 'ZetLyr'], ['ZetLyr', 'DelLyr'], ['DelLyr', 'GamLyr'], ['GamLyr', 'BetLyr'], ['BetLyr', 'ZetLyr'],
    ],
  },
  {
    abbr: 'Aql',
    name: 'Aquila',
    labelRa: 19.65,
    labelDec: 5.5,
    lines: [
      ['GamAql', 'AlpAql'], ['AlpAql', 'BetAql'], ['AlpAql', 'DelAql'],
      ['DelAql', 'ZetAql'], ['DelAql', 'LamAql'], ['DelAql', 'TheAql'], ['BetAql', 'TheAql'],
    ],
  },
  {
    abbr: 'Leo',
    name: 'Leo',
    labelRa: 10.7,
    labelDec: 17.5,
    lines: [
      ['EpsLeo', 'MuLeo'], ['MuLeo', 'ZetLeo'], ['ZetLeo', 'GamLeo'], ['GamLeo', 'EtaLeo'], ['EtaLeo', 'AlpLeo'],
      ['GamLeo', 'DelLeo'], ['DelLeo', 'BetLeo'], ['BetLeo', 'TheLeo'], ['TheLeo', 'AlpLeo'],
    ],
  },
  {
    abbr: 'Boo',
    name: 'Boötes',
    labelRa: 14.6,
    labelDec: 29.0,
    lines: [
      ['EtaBoo', 'AlpBoo'], ['AlpBoo', 'EpsBoo'], ['EpsBoo', 'DelBoo'], ['DelBoo', 'BetBoo'],
      ['BetBoo', 'GamBoo'], ['GamBoo', 'RhoBoo'], ['RhoBoo', 'AlpBoo'],
    ],
  },
  {
    abbr: 'CrB',
    name: 'Corona Borealis',
    labelRa: 15.65,
    labelDec: 28.5,
    lines: [
      ['TheCrB', 'BetCrB'], ['BetCrB', 'AlpCrB'], ['AlpCrB', 'GamCrB'], ['GamCrB', 'EpsCrB'],
    ],
  },
  {
    abbr: 'Her',
    name: 'Hercules',
    labelRa: 16.9,
    labelDec: 31.0,
    lines: [
      ['EtaHer', 'PiHer'], ['PiHer', 'EpsHer'], ['EpsHer', 'ZetHer'], ['ZetHer', 'EtaHer'],
      ['ZetHer', 'BetHer'], ['EpsHer', 'DelHer'], ['DelHer', 'AlpHer'],
    ],
  },
  {
    abbr: 'Vir',
    name: 'Virgo',
    labelRa: 13.0,
    labelDec: -1.5,
    lines: [
      ['BetVir', 'EtaVir'], ['EtaVir', 'GamVir'], ['GamVir', 'DelVir'], ['DelVir', 'EpsVir'],
      ['GamVir', 'AlpVir'], ['AlpVir', 'ZetVir'], ['ZetVir', 'DelVir'],
    ],
  },
  {
    abbr: 'Lib',
    name: 'Libra',
    labelRa: 15.2,
    labelDec: -16.0,
    lines: [
      ['AlpLib', 'BetLib'], ['BetLib', 'GamLib'], ['GamLib', 'AlpLib'], ['AlpLib', 'SigLib'],
    ],
  },
  {
    abbr: 'Sco',
    name: 'Scorpius',
    labelRa: 16.85,
    labelDec: -31.5,
    lines: [
      ['BetSco', 'DelSco'], ['DelSco', 'PiSco'], ['DelSco', 'SigSco'], ['SigSco', 'AlpSco'],
      ['AlpSco', 'TauSco'], ['TauSco', 'EpsSco'], ['EpsSco', 'MuSco'], ['MuSco', 'ZetSco'],
      ['ZetSco', 'EtaSco'], ['EtaSco', 'TheSco'], ['TheSco', 'IotSco'], ['IotSco', 'KapSco'],
      ['KapSco', 'LamSco'], ['LamSco', 'UpsSco'],
    ],
  },
  {
    abbr: 'Sgr',
    name: 'Sagittarius',
    labelRa: 18.6,
    labelDec: -29.0,
    lines: [
      ['GamSgr', 'DelSgr'], ['DelSgr', 'EpsSgr'], ['EpsSgr', 'GamSgr'],
      ['DelSgr', 'LamSgr'], ['LamSgr', 'PhiSgr'], ['PhiSgr', 'DelSgr'],
      ['PhiSgr', 'SigSgr'], ['SigSgr', 'TauSgr'], ['TauSgr', 'ZetSgr'], ['ZetSgr', 'EpsSgr'], ['ZetSgr', 'PhiSgr'],
    ],
  },
  {
    abbr: 'Oph',
    name: 'Ophiuchus',
    labelRa: 17.1,
    labelDec: -2.0,
    lines: [
      ['AlpOph', 'BetOph'], ['BetOph', 'EtaOph'], ['EtaOph', 'ZetOph'], ['ZetOph', 'DelOph'], ['DelOph', 'KapOph'], ['KapOph', 'AlpOph'],
    ],
  },
  {
    abbr: 'Ari',
    name: 'Aries',
    labelRa: 2.0,
    labelDec: 21.5,
    lines: [['AlpAri', 'BetAri'], ['BetAri', 'GamAri']],
  },
  {
    abbr: 'Psc',
    name: 'Pisces',
    labelRa: 0.6,
    labelDec: 7.5,
    lines: [['EtaPsc', 'AlpPsc'], ['AlpPsc', 'OmePsc'], ['OmePsc', 'GamPsc']],
  },
  {
    abbr: 'Aqr',
    name: 'Aquarius',
    labelRa: 22.2,
    labelDec: -6.0,
    lines: [['BetAqr', 'AlpAqr'], ['AlpAqr', 'GamAqr'], ['AlpAqr', 'DelAqr']],
  },
  {
    abbr: 'Cap',
    name: 'Capricornus',
    labelRa: 21.0,
    labelDec: -18.5,
    lines: [['AlpCap', 'BetCap'], ['BetCap', 'PsiCap'], ['PsiCap', 'ZetCap'], ['ZetCap', 'DelCap'], ['DelCap', 'BetCap']],
  },
  {
    abbr: 'Cnc',
    name: 'Cancer',
    labelRa: 8.65,
    labelDec: 18.0,
    lines: [['IotCnc', 'DelCnc'], ['DelCnc', 'BetCnc'], ['DelCnc', 'AlpCnc']],
  },
  {
    abbr: 'Cet',
    name: 'Cetus',
    labelRa: 1.7,
    labelDec: -7.5,
    lines: [['AlpCet', 'GamCet'], ['GamCet', 'TauCet'], ['TauCet', 'EtaCet'], ['EtaCet', 'BetCet']],
  },
  {
    abbr: 'Hya',
    name: 'Hydra',
    labelRa: 10.6,
    labelDec: -12.0,
    lines: [['ZetHya', 'AlpHya'], ['AlpHya', 'NuHya'], ['NuHya', 'GamHya'], ['GamHya', 'PiHya']],
  },
  {
    abbr: 'Cru',
    name: 'Crux',
    labelRa: 12.5,
    labelDec: -60.0,
    lines: [['AlpCru', 'GamCru'], ['BetCru', 'DelCru']],
  },
  {
    abbr: 'Cen',
    name: 'Centaurus',
    labelRa: 13.7,
    labelDec: -50.0,
    lines: [
      ['AlpCen', 'BetCen'], ['BetCen', 'EpsCen'], ['EpsCen', 'ZetCen'], ['ZetCen', 'EtaCen'],
      ['EtaCen', 'TheCen'], ['EpsCen', 'GamCen'], ['GamCen', 'DelCen'],
    ],
  },
  {
    abbr: 'Car',
    name: 'Carina',
    labelRa: 8.6,
    labelDec: -61.0,
    lines: [['AlpCar', 'EpsCar'], ['EpsCar', 'IotCar'], ['IotCar', 'TheCar'], ['TheCar', 'BetCar']],
  },
  {
    abbr: 'Vel',
    name: 'Vela',
    labelRa: 8.85,
    labelDec: -50.0,
    lines: [['GamVel', 'DelVel'], ['DelVel', 'KapVel'], ['KapVel', 'LamVel'], ['LamVel', 'GamVel']],
  },
  {
    abbr: 'Crv',
    name: 'Corvus',
    labelRa: 12.38,
    labelDec: -20.0,
    lines: [['GamCrv', 'DelCrv'], ['DelCrv', 'BetCrv'], ['BetCrv', 'EpsCrv'], ['EpsCrv', 'GamCrv']],
  },
  {
    abbr: 'TrA',
    name: 'Triangulum Australe',
    labelRa: 16.0,
    labelDec: -67.0,
    lines: [['AlpTrA', 'BetTrA'], ['BetTrA', 'GamTrA'], ['GamTrA', 'AlpTrA']],
  },
  {
    abbr: 'Gru',
    name: 'Grus',
    labelRa: 22.25,
    labelDec: -44.0,
    lines: [['GamGru', 'AlpGru'], ['AlpGru', 'BetGru']],
  },
] as const;

/**
 * Convert IAU 1958 Galactic coordinates (l, b in degrees) to J2000 Equatorial (RA in hours, Dec in degrees).
 * Used to project the authentic Milky Way galactic plane and core across the observer's sky dome.
 */
export function galacticToEquatorialJ2000(lDeg: number, bDeg: number): { ra: number; dec: number } {
  const DEG = Math.PI / 180;
  // J2000 North Galactic Pole & Galactic Center longitude offset
  const raNGP = 192.85948 * DEG;
  const decNGP = 27.12825 * DEG;
  const lNCP = 122.93192 * DEG;

  const l = lDeg * DEG;
  const b = bDeg * DEG;

  const sinDec =
    Math.sin(b) * Math.sin(decNGP) +
    Math.cos(b) * Math.cos(decNGP) * Math.cos(lNCP - l);
  const decRad = Math.asin(Math.max(-1, Math.min(1, sinDec)));

  const y = Math.cos(b) * Math.sin(lNCP - l);
  const x =
    Math.sin(b) * Math.cos(decNGP) -
    Math.cos(b) * Math.sin(decNGP) * Math.cos(lNCP - l);

  let raDeg = (raNGP + Math.atan2(y, x)) / DEG;
  raDeg = ((raDeg % 360) + 360) % 360;

  return { ra: raDeg / 15, dec: decRad / DEG };
}

/**
 * Precomputed Milky Way centerline sample points (every 5° of Galactic longitude, 0°..355°).
 * Includes relative brightness weight (brightest near Galactic Core l=0° in Sagittarius).
 */
export const MILKY_WAY_GALACTIC_PLANE: ReadonlyArray<{
  l: number;
  ra: number;
  dec: number;
  brightness: number;
}> = Array.from({ length: 72 }, (_, i) => {
  const l = i * 5;
  const { ra, dec } = galacticToEquatorialJ2000(l, 0);
  // Angular distance from Galactic Center (l = 0°)
  const distFromCore = Math.min(l, 360 - l);
  // Core (Sagittarius/Scorpius) is brightest; Cygnus & Carina arms add secondary structure
  const coreWeight = Math.exp(-Math.pow(distFromCore / 48, 2));
  const cygnusBoost = 0.35 * Math.exp(-Math.pow((l - 75) / 28, 2));
  const carinaBoost = 0.35 * Math.exp(-Math.pow((l - 290) / 28, 2));
  const brightness = Math.min(1, 0.22 + 0.68 * coreWeight + cygnusBoost + carinaBoost);
  return { l, ra, dec, brightness };
});

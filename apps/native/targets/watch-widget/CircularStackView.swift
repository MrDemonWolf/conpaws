//
//  CircularStackView.swift
//  ConPaws
//
//  Created by Nathanial Henniges on 2026-11-23.
//  Copyright © 2026 MrDemonWolf, Inc. All rights reserved.
//

import SwiftUI

/// One stacked circle layout from `ConPawsComplicationFace.stackLayouts`:
/// the glyph, when there is room for it, over the value and its detail.
struct CircularStackView: View {
  let layout: ConPawsComplicationFace.StackLayout

  var body: some View {
    VStack(spacing: 0) {
      if let glyph = layout.glyph {
        ComplicationGlyphView(glyph: glyph)
      }
      CircularStackText(value: layout.value, detail: layout.detail, flag: layout.flag)
    }
  }
}

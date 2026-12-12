//
//  SectionLabel.swift
//  ConPaws
//
//  Created by Nathanial Henniges on 2026-11-23.
//  Copyright © 2026 MrDemonWolf, Inc. All rights reserved.
//

import SwiftUI

/// A label between cards, inset to the cards' text edge.
struct SectionLabel: View {
  let title: String

  var body: some View {
    Text(title)
      .font(.caption2.bold())
      .foregroundStyle(.secondary)
      .padding(.horizontal, WatchMetrics.cardInset)
      .padding(.top, 2)
      .accessibilityAddTraits(.isHeader)
  }
}

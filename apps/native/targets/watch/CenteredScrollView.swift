//
//  CenteredScrollView.swift
//  ConPaws
//
//  Created by Nathanial Henniges on 2026-11-23.
//  Copyright © 2026 MrDemonWolf, Inc. All rights reserved.
//

import SwiftUI

/// Centers short content on the screen and scrolls it once it outgrows the
/// screen (large Dynamic Type, long translations), so it never clips.
struct CenteredScrollView<Content: View>: View {
  @ViewBuilder var content: Content

  var body: some View {
    ViewThatFits(in: .vertical) {
      content
      ScrollView {
        content
      }
    }
  }
}

//
//  WatchPlanAction.swift
//  ConPaws
//
//  Created by Nathanial Henniges on 2026-11-23.
//  Copyright © 2026 MrDemonWolf, Inc. All rights reserved.
//

import Foundation

/// Add or remove, as the detail screen's last control.
struct WatchPlanAction {
  enum Kind {
    case add
    case remove
  }

  let kind: Kind
  /// Sent and not yet confirmed by a snapshot from the phone.
  let isPending: Bool
  var isLocal = false
  let perform: () -> Void

  /// The command this button sends to the phone.
  var commandAction: ConPawsWatchCommand.Action {
    switch kind {
    case .add: .save
    case .remove: .remove
    }
  }
}

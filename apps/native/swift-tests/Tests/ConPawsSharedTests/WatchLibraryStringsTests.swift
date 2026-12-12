//
//  WatchLibraryStringsTests.swift
//  ConPaws
//
//  Created by Nathanial Henniges on 2026-12-11.
//  Copyright © 2026 MrDemonWolf, Inc. All rights reserved.
//

import Foundation
import Testing
@testable import ConPawsShared

struct WatchLibraryStringsTests {
  @Test(arguments: ConPawsLanguage.allCases)
  func libraryFollowsTheAppsLanguage(language: ConPawsLanguage) {
    let library = ConPawsStrings.resolve(language.rawValue).library
    let english = ConPawsStrings.english.library
    #expect(library.language == language)
    for (text, original) in zip(library.labels + library.messages, english.labels + english.messages) {
      #expect(!text.isEmpty)
      #expect(text == text.trimmingCharacters(in: .whitespacesAndNewlines))
      #expect(!text.contains("%"))
      if language != .en {
        #expect(text != original, "\(language.rawValue) still reads “\(original)”")
      }
    }
  }

  @Test(arguments: ConPawsLanguage.allCases)
  func sourceAndDestructiveActionsAreDistinct(language: ConPawsLanguage) {
    let library = ConPawsStrings.table(for: language).library
    // Czech inflects the name in “z iPhonu”.
    let phone = language == .cs ? "iPhonu" : "iPhone"
    #expect(library.fromPhone.contains(phone))
    #expect(library.automaticHint.contains(phone))
    #expect(library.chooseHint.contains(phone))
    #expect(library.syncHint.contains(language == .pl ? "iPhonie" : phone))
    #expect(library.syncHint.contains("ConPaws"))
    #expect(library.syncHint != library.chooseHint)
    #expect(library.fromPhone != library.onWatch)
    #expect(library.remove != library.deleteDownload)
    #expect(library.downloadHint != library.deleteHint)
    #expect(library.noPlan != library.noEvents)
    #expect(library.incompletePlan != library.noPlan)
    #expect(library.incompletePlan != library.syncHint)
    #expect(library.noEvents != library.partial)
    #expect(library.notListed != library.unpublished)
    #expect(library.notListed != library.allCancelled)
    #expect(library.notListed != library.checkFailed)
    #expect(library.allCancelled != library.noEvents)
    #expect(library.allCancelled != library.loadError)
    #expect(library.myPlan != library.allEvents)
    #expect(library.allDays != library.allEvents)
    let failures = [library.catalogError, library.offline, library.storageError, library.loadError, library.checkFailed]
    #expect(Set(failures).count == failures.count)
  }

  @Test(arguments: ConPawsLanguage.allCases)
  func shortLabelsAndExplanations(language: ConPawsLanguage) {
    let library = ConPawsStrings.table(for: language).library
    // The phone title is also “Conventions” in French and German.
    // watch-strings-parity.test.ts checks it against every phone catalog.
    #expect((1...14).contains(library.conventionsTitle.count))
    #expect(!library.conventionsTitle.contains("%"))
    #expect(library.catalog.count <= 10)
    for label in library.labels {
      #expect(label.count <= 28, "\(language.rawValue) label: \(label)")
    }
    for message in library.messages {
      #expect(message.count <= 80, "\(language.rawValue) message: \(message)")
    }
  }

  @Test(arguments: ConPawsLanguage.allCases)
  func agendaLabelsLeaveNoPlaceholders(language: ConPawsLanguage) {
    let words = ConPawsStrings.table(for: language).library
    let gaps: [WatchAgendaGap] = [.free(15), .free(60), .free(75), .backToBack, .overlap(15)]
    let labels = gaps.map { words.label(for: $0) }
    #expect(Set(labels).count == gaps.count)
    for text in labels {
      #expect(!text.isEmpty && !text.contains("{") && !text.contains("}"))
    }
  }

  @Test func readableGapsUseHoursMinutesAndDifferentOverlapText() {
    let words = ConPawsStrings.english.library
    #expect(words.label(for: .free(60)) == "1 h free")
    #expect(words.label(for: .free(75)) == "1 h 15 min free")
    #expect(words.label(for: .free(15)) == "15 min free")
    #expect(words.label(for: .overlap(15)) == "15 min overlap")
    let overnight = WatchAgendaGap.overlap(15, sourceTitle: "Night Dance")
    #expect(words.label(for: overnight) == "15 min overlap\nNight Dance")
    #expect(words.label(for: overnight, hideTitles: true) == "15 min overlap")
    #expect(words.label(for: .backToBack) == "Back-to-back")
  }

  @Test func aBadResponseDoesNotTellPeopleToReconnect() {
    let words = ConPawsStrings.english.library
    #expect(words.catalogFailure(URLError(.notConnectedToInternet), loadingIndex: true) == words.offline)
    #expect(words.catalogFailure(URLError(.badServerResponse), loadingIndex: true) == words.catalogError)
    #expect(words.catalogFailure(URLError(.cannotParseResponse), loadingIndex: false) == words.loadError)
    #expect(words.catalogFailure(CocoaError(.fileWriteOutOfSpace), loadingIndex: false) == words.storageError)
  }

  @Test func regionalVariantsKeepTheirOwnScheduleTerms() {
    #expect(ConPawsStrings.resolve("es-MX").library.download == "Descargar horario")
    #expect(ConPawsStrings.resolve("es_ES").library.download == "Descargar agenda")
    #expect(ConPawsStrings.resolve("pt-BR").library.download == "Baixar programação")
    #expect(ConPawsStrings.resolve("pt-PT").library.download == "Transferir programa")
    #expect(ConPawsStrings.resolve("zh-Hant-HK").library.download == "下載行程")
    #expect(ConPawsStrings.resolve("zh-Hans").library.download == "下载日程")
  }

  @Test func englishExplainsWhereThePlanLives() {
    let library = ConPawsStrings.english.library
    #expect(library.automaticHint == "Show the next convention from your iPhone.")
    #expect(library.downloadHint == "This schedule and your picks stay on this Watch.")
    #expect(library.save == "Save on Watch")
    #expect(library.remove == "Remove from plan")
    #expect(library.deleteDownload == "Delete download")
    #expect(library.deleteHint == "This removes the schedule and its saved events from this Watch.")
    #expect(library.myPlan == "My plan")
    #expect(library.allDays == "All days")
    #expect(library.syncHint == "Open ConPaws on your iPhone to sync your saved conventions.")
    #expect(library.incompletePlan == "Some events may be missing. See your full plan on iPhone.")
    #expect(library.loadError == "Couldn’t open the schedule.")
    #expect(library.checkFailed == "Couldn’t update. Your saved schedule is still available.")
    #expect(library.notListed == "Not in the catalog. Showing your saved copy.")
    #expect(library.partial == "More events may be added.")
  }
}

private extension WatchLibraryStrings {
  var labels: [String] {
    [
      day, catalog, myConventions, automatic, showOnWatch, showingNow, fromPhone, onWatch, findConvention,
      download, refresh, allEvents, myPlan, allDays, save, remove, deleteDownload, stored, loading, updated, retry,
    ]
  }

  var messages: [String] {
    [
      catalogError, automaticHint, downloadHint, offline, noConventions, noEvents, storageError, deleteHint,
      noPlan, allCancelled, chooseHint, loadError, checkFailed, unpublished, notListed, partial, syncHint,
      incompletePlan,
    ]
  }
}

//
//  WatchLibraryStrings.swift
//  ConPaws
//
//  Created by Nathanial Henniges on 2026-12-11.
//  Copyright © 2026 MrDemonWolf, Inc. All rights reserved.
//

extension ConPawsStrings {
  /// Follows the selected app language, including the regional variants.
  var library: WatchLibraryStrings {
    WatchLibraryStrings.table(for: language)
  }
}

/// The Watch library distinguishes schedules synced from iPhone from downloads
/// and picks stored only on the watch. Keep both sources clear in every language.
struct WatchLibraryStrings: Sendable {
  let language: ConPawsLanguage
  let myConventions: String
  let automatic: String
  let automaticHint: String
  let showOnWatch: String
  let showingNow: String
  let fromPhone: String
  let onWatch: String
  let findConvention: String
  let download: String
  let refresh: String
  let allEvents: String
  let save: String
  let remove: String
  let deleteDownload: String
  let downloadHint: String
  let offline: String
  let noConventions: String
  let noEvents: String
  let stored: String
  let loading: String
  let updated: String
  let storageError: String
  let deleteHint: String
  let noPlan: String
  let chooseHint: String
  let retry: String

  static func table(for language: ConPawsLanguage) -> WatchLibraryStrings {
    switch language {
    case .en: en
    case .es419: es419
    case .esES: esES
    case .ptBR: ptBR
    case .ptPT: ptPT
    case .ja: ja
    case .zhTW: zhTW
    case .zhCN: zhCN
    case .ko: ko
    case .de: de
    case .fr: fr
    case .pl: pl
    case .it: it
    case .nl: nl
    case .ms: ms
    case .sv: sv
    case .da: da
    case .nb: nb
    case .fi: fi
    case .cs: cs
    case .hu: hu
    case .uk: uk
    case .ru: ru
    }
  }

  private static let en = WatchLibraryStrings(
    language: .en,
    myConventions: "My Conventions",
    automatic: "Automatic",
    automaticHint: "Show the next convention from your iPhone.",
    showOnWatch: "Show on Watch",
    showingNow: "Showing now",
    fromPhone: "From iPhone",
    onWatch: "On this Watch",
    findConvention: "Find a Convention",
    download: "Download schedule",
    refresh: "Check for updates",
    allEvents: "All events",
    save: "Save on Watch",
    remove: "Remove from plan",
    deleteDownload: "Delete download",
    downloadHint: "This schedule and your picks stay on this Watch.",
    offline: "Can’t connect. Try again when you’re online.",
    noConventions: "No conventions available.",
    noEvents: "No events published yet.",
    stored: "Available offline",
    loading: "Loading…",
    updated: "Up to date",
    storageError: "Couldn’t save. Try again.",
    deleteHint: "This removes the schedule and its saved events from this Watch.",
    noPlan: "Save events from the schedule to see them here.",
    chooseHint: "Choose a convention from your iPhone or download one here.",
    retry: "Try again"
  )

  private static let es419 = WatchLibraryStrings(
    language: .es419,
    myConventions: "Mis convenciones",
    automatic: "Automático",
    automaticHint: "Muestra la próxima convención de tu iPhone.",
    showOnWatch: "Mostrar en el reloj",
    showingNow: "En pantalla",
    fromPhone: "Del iPhone",
    onWatch: "En este reloj",
    findConvention: "Buscar convención",
    download: "Descargar horario",
    refresh: "Buscar actualizaciones",
    allEvents: "Todos los eventos",
    save: "Guardar en el reloj",
    remove: "Quitar del plan",
    deleteDownload: "Borrar descarga",
    downloadHint: "El horario y tus eventos se guardan solo en este reloj.",
    offline: "Sin conexión. Inténtalo de nuevo cuando tengas internet.",
    noConventions: "No hay convenciones disponibles.",
    noEvents: "Aún no se publicaron eventos.",
    stored: "Disponible sin conexión",
    loading: "Cargando…",
    updated: "Al día",
    storageError: "No se pudo guardar. Inténtalo de nuevo.",
    deleteHint: "Se borrarán de este reloj el horario y los eventos que guardaste.",
    noPlan: "Guarda eventos del horario para verlos aquí.",
    chooseHint: "Elige una convención de tu iPhone o descarga una aquí.",
    retry: "Reintentar"
  )

  private static let esES = WatchLibraryStrings(
    language: .esES,
    myConventions: "Mis convenciones",
    automatic: "Automático",
    automaticHint: "Muestra la próxima convención de tu iPhone.",
    showOnWatch: "Mostrar en el reloj",
    showingNow: "En pantalla",
    fromPhone: "Del iPhone",
    onWatch: "En este reloj",
    findConvention: "Buscar convención",
    download: "Descargar agenda",
    refresh: "Buscar actualizaciones",
    allEvents: "Todos los eventos",
    save: "Guardar en el reloj",
    remove: "Quitar del plan",
    deleteDownload: "Eliminar descarga",
    downloadHint: "La agenda y tus eventos se guardan solo en este reloj.",
    offline: "Sin conexión. Vuelve a intentarlo cuando tengas internet.",
    noConventions: "No hay convenciones disponibles.",
    noEvents: "Aún no se han publicado eventos.",
    stored: "Disponible sin conexión",
    loading: "Cargando…",
    updated: "Al día",
    storageError: "No se ha podido guardar. Vuelve a intentarlo.",
    deleteHint: "Se eliminarán de este reloj la agenda y los eventos guardados.",
    noPlan: "Guarda eventos de la agenda para verlos aquí.",
    chooseHint: "Elige una convención de tu iPhone o descarga una aquí.",
    retry: "Reintentar"
  )

  private static let ptBR = WatchLibraryStrings(
    language: .ptBR,
    myConventions: "Minhas convenções",
    automatic: "Automático",
    automaticHint: "Mostra a próxima convenção do seu iPhone.",
    showOnWatch: "Mostrar no relógio",
    showingNow: "Na tela",
    fromPhone: "Do iPhone",
    onWatch: "Neste relógio",
    findConvention: "Buscar convenção",
    download: "Baixar programação",
    refresh: "Buscar atualizações",
    allEvents: "Todos os eventos",
    save: "Salvar no relógio",
    remove: "Remover do plano",
    deleteDownload: "Excluir download",
    downloadHint: "A programação e suas escolhas ficam só neste relógio.",
    offline: "Sem conexão. Tente de novo quando estiver online.",
    noConventions: "Nenhuma convenção disponível.",
    noEvents: "Nenhum evento publicado ainda.",
    stored: "Disponível offline",
    loading: "Carregando…",
    updated: "Em dia",
    storageError: "Não foi possível salvar. Tente de novo.",
    deleteHint: "A programação e os eventos salvos serão excluídos deste relógio.",
    noPlan: "Salve eventos da programação para vê-los aqui.",
    chooseHint: "Escolha uma convenção do seu iPhone ou baixe uma aqui.",
    retry: "Tentar de novo"
  )

  private static let ptPT = WatchLibraryStrings(
    language: .ptPT,
    myConventions: "As minhas convenções",
    automatic: "Automático",
    automaticHint: "Mostra a próxima convenção do teu iPhone.",
    showOnWatch: "Mostrar no relógio",
    showingNow: "No ecrã",
    fromPhone: "Do iPhone",
    onWatch: "Neste relógio",
    findConvention: "Procurar convenção",
    download: "Transferir programa",
    refresh: "Procurar atualizações",
    allEvents: "Todos os eventos",
    save: "Guardar no relógio",
    remove: "Remover do plano",
    deleteDownload: "Apagar transferência",
    downloadHint: "O programa e as tuas escolhas ficam só neste relógio.",
    offline: "Sem ligação. Tenta de novo quando tiveres internet.",
    noConventions: "Não há convenções disponíveis.",
    noEvents: "Ainda não há eventos publicados.",
    stored: "Disponível offline",
    loading: "A carregar…",
    updated: "Atualizado",
    storageError: "Não foi possível guardar. Tenta de novo.",
    deleteHint: "O programa e os eventos guardados serão apagados deste relógio.",
    noPlan: "Guarda eventos do programa para os veres aqui.",
    chooseHint: "Escolhe uma convenção do teu iPhone ou transfere uma aqui.",
    retry: "Tentar novamente"
  )

  private static let ja = WatchLibraryStrings(
    language: .ja,
    myConventions: "マイコンベンション",
    automatic: "自動",
    automaticHint: "iPhoneの次のコンベンションを表示します。",
    showOnWatch: "Watchに表示",
    showingNow: "表示中",
    fromPhone: "iPhoneから",
    onWatch: "このWatch上",
    findConvention: "コンベンションを探す",
    download: "スケジュールをダウンロード",
    refresh: "更新を確認",
    allEvents: "すべてのイベント",
    save: "Watchに保存",
    remove: "プランから外す",
    deleteDownload: "ダウンロードを削除",
    downloadHint: "スケジュールと選んだイベントはこのWatchにのみ保存されます。",
    offline: "接続できません。オンラインになったら再試行してください。",
    noConventions: "利用できるコンベンションはありません。",
    noEvents: "イベントはまだ公開されていません。",
    stored: "オフラインで利用可能",
    loading: "読み込み中…",
    updated: "最新です",
    storageError: "保存できませんでした。再試行してください。",
    deleteHint: "このWatchからスケジュールと保存したイベントが削除されます。",
    noPlan: "スケジュールからイベントを保存すると、ここに表示されます。",
    chooseHint: "iPhoneのコンベンションを選ぶか、ここでダウンロードしてください。",
    retry: "再試行"
  )

  private static let zhTW = WatchLibraryStrings(
    language: .zhTW,
    myConventions: "我的展會",
    automatic: "自動",
    automaticHint: "顯示 iPhone 上的下一場展會。",
    showOnWatch: "在手錶上顯示",
    showingNow: "顯示中",
    fromPhone: "來自 iPhone",
    onWatch: "在這支手錶上",
    findConvention: "尋找展會",
    download: "下載行程",
    refresh: "檢查更新",
    allEvents: "所有活動",
    save: "儲存至手錶",
    remove: "從計畫中移除",
    deleteDownload: "刪除下載項目",
    downloadHint: "行程和你選的活動只會儲存在這支手錶上。",
    offline: "無法連線。請連上網路後再試一次。",
    noConventions: "目前沒有可用的展會。",
    noEvents: "尚未公布任何活動。",
    stored: "可離線使用",
    loading: "載入中…",
    updated: "已是最新版本",
    storageError: "無法儲存。請再試一次。",
    deleteHint: "這會從這支手錶刪除行程和已儲存的活動。",
    noPlan: "從行程中儲存活動，就能在這裡查看。",
    chooseHint: "選擇 iPhone 上的展會，或在這裡下載。",
    retry: "重試"
  )

  private static let zhCN = WatchLibraryStrings(
    language: .zhCN,
    myConventions: "我的展会",
    automatic: "自动",
    automaticHint: "显示 iPhone 上的下一场展会。",
    showOnWatch: "在手表上显示",
    showingNow: "正在显示",
    fromPhone: "来自 iPhone",
    onWatch: "在这块手表上",
    findConvention: "查找展会",
    download: "下载日程",
    refresh: "检查更新",
    allEvents: "所有活动",
    save: "保存到手表",
    remove: "从计划中移除",
    deleteDownload: "删除下载项",
    downloadHint: "日程和你选的活动只会保存在这块手表上。",
    offline: "无法连接。请联网后重试。",
    noConventions: "暂无可用的展会。",
    noEvents: "尚未发布任何活动。",
    stored: "可离线使用",
    loading: "加载中…",
    updated: "已是最新版本",
    storageError: "无法保存。请重试。",
    deleteHint: "这会从这块手表中删除日程和已保存的活动。",
    noPlan: "从日程中保存活动，即可在这里查看。",
    chooseHint: "选择 iPhone 上的展会，或在这里下载。",
    retry: "重试"
  )

  private static let ko = WatchLibraryStrings(
    language: .ko,
    myConventions: "내 컨벤션",
    automatic: "자동",
    automaticHint: "iPhone에 있는 다음 컨벤션을 표시합니다.",
    showOnWatch: "시계에 표시",
    showingNow: "표시 중",
    fromPhone: "iPhone에서 가져옴",
    onWatch: "이 시계에 저장됨",
    findConvention: "컨벤션 찾기",
    download: "일정표 다운로드",
    refresh: "업데이트 확인",
    allEvents: "모든 이벤트",
    save: "시계에 저장",
    remove: "내 일정에서 제거",
    deleteDownload: "다운로드 삭제",
    downloadHint: "일정표와 선택한 이벤트는 이 시계에만 저장됩니다.",
    offline: "연결할 수 없습니다. 인터넷에 연결한 후 다시 시도하세요.",
    noConventions: "이용 가능한 컨벤션이 없습니다.",
    noEvents: "아직 공개된 이벤트가 없습니다.",
    stored: "오프라인 사용 가능",
    loading: "불러오는 중…",
    updated: "최신 상태",
    storageError: "저장하지 못했습니다. 다시 시도하세요.",
    deleteHint: "이 시계에서 일정표와 저장한 이벤트가 삭제됩니다.",
    noPlan: "일정표에서 이벤트를 저장하면 여기에 표시됩니다.",
    chooseHint: "iPhone에 있는 컨벤션을 선택하거나 여기에서 다운로드하세요.",
    retry: "다시 시도"
  )

  private static let de = WatchLibraryStrings(
    language: .de,
    myConventions: "Meine Conventions",
    automatic: "Automatisch",
    automaticHint: "Zeigt die nächste Convention von deinem iPhone.",
    showOnWatch: "Auf der Watch zeigen",
    showingNow: "Wird angezeigt",
    fromPhone: "Vom iPhone",
    onWatch: "Auf dieser Watch",
    findConvention: "Convention suchen",
    download: "Zeitplan herunterladen",
    refresh: "Nach Updates suchen",
    allEvents: "Alle Events",
    save: "Auf Watch speichern",
    remove: "Aus dem Plan entfernen",
    deleteDownload: "Download löschen",
    downloadHint: "Zeitplan und Auswahl bleiben nur auf dieser Watch.",
    offline: "Keine Verbindung. Versuch es wieder, wenn du online bist.",
    noConventions: "Keine Conventions verfügbar.",
    noEvents: "Noch keine Events veröffentlicht.",
    stored: "Offline verfügbar",
    loading: "Laden…",
    updated: "Aktuell",
    storageError: "Sichern fehlgeschlagen. Versuch es erneut.",
    deleteHint: "Der Zeitplan und gespeicherte Events werden von dieser Watch gelöscht.",
    noPlan: "Speichere Events im Zeitplan, um sie hier zu sehen.",
    chooseHint: "Wähle eine Convention vom iPhone oder lade hier eine herunter.",
    retry: "Erneut versuchen"
  )

  private static let fr = WatchLibraryStrings(
    language: .fr,
    myConventions: "Mes conventions",
    automatic: "Automatique",
    automaticHint: "Affiche la prochaine convention de votre iPhone.",
    showOnWatch: "Afficher sur la montre",
    showingNow: "À l’écran",
    fromPhone: "Depuis l’iPhone",
    onWatch: "Sur cette montre",
    findConvention: "Trouver une convention",
    download: "Télécharger le programme",
    refresh: "Vérifier les mises à jour",
    allEvents: "Tous les événements",
    save: "Enregistrer sur la montre",
    remove: "Retirer du plan",
    deleteDownload: "Supprimer le téléchargement",
    downloadHint: "Le programme et vos choix restent sur cette montre uniquement.",
    offline: "Connexion impossible. Réessayez une fois en ligne.",
    noConventions: "Aucune convention disponible.",
    noEvents: "Aucun événement publié pour le moment.",
    stored: "Disponible hors ligne",
    loading: "Chargement…",
    updated: "À jour",
    storageError: "Enregistrement impossible. Réessayez.",
    deleteHint: "Le programme et les événements enregistrés seront retirés de cette montre.",
    noPlan: "Enregistrez des événements du programme pour les voir ici.",
    chooseHint: "Choisissez une convention de votre iPhone ou téléchargez-en une ici.",
    retry: "Réessayer"
  )

  private static let pl = WatchLibraryStrings(
    language: .pl,
    myConventions: "Moje konwenty",
    automatic: "Automatycznie",
    automaticHint: "Pokaż następny konwent z iPhone’a.",
    showOnWatch: "Pokaż na zegarku",
    showingNow: "Na ekranie",
    fromPhone: "Z iPhone’a",
    onWatch: "Na tym zegarku",
    findConvention: "Znajdź konwent",
    download: "Pobierz program",
    refresh: "Sprawdź aktualizacje",
    allEvents: "Wszystkie wydarzenia",
    save: "Zapisz na zegarku",
    remove: "Usuń z planu",
    deleteDownload: "Usuń pobrany program",
    downloadHint: "Program i wybrane wydarzenia zostaną tylko na tym zegarku.",
    offline: "Brak połączenia. Spróbuj ponownie po połączeniu z siecią.",
    noConventions: "Brak dostępnych konwentów.",
    noEvents: "Nie opublikowano jeszcze wydarzeń.",
    stored: "Dostępne offline",
    loading: "Wczytywanie…",
    updated: "Aktualny program",
    storageError: "Nie udało się zapisać. Spróbuj ponownie.",
    deleteHint: "Z tego zegarka znikną program i zapisane wydarzenia.",
    noPlan: "Zapisz wydarzenia z programu, aby je tu zobaczyć.",
    chooseHint: "Wybierz konwent z iPhone’a lub pobierz go tutaj.",
    retry: "Spróbuj ponownie"
  )

  private static let it = WatchLibraryStrings(
    language: .it,
    myConventions: "Le mie convention",
    automatic: "Automatico",
    automaticHint: "Mostra la prossima convention dell’iPhone.",
    showOnWatch: "Mostra su Watch",
    showingNow: "In uso",
    fromPhone: "Da iPhone",
    onWatch: "Su questo Watch",
    findConvention: "Trova una convention",
    download: "Scarica il programma",
    refresh: "Verifica aggiornamenti",
    allEvents: "Tutti gli eventi",
    save: "Salva su Watch",
    remove: "Rimuovi dal piano",
    deleteDownload: "Elimina download",
    downloadHint: "Il programma e le tue scelte restano solo su questo Watch.",
    offline: "Connessione assente. Riprova quando sei online.",
    noConventions: "Nessuna convention disponibile.",
    noEvents: "Ancora nessun evento pubblicato.",
    stored: "Disponibile offline",
    loading: "Caricamento…",
    updated: "Aggiornato",
    storageError: "Salvataggio non riuscito. Riprova.",
    deleteHint: "Il programma e gli eventi salvati verranno eliminati da questo Watch.",
    noPlan: "Salva gli eventi del programma per vederli qui.",
    chooseHint: "Scegli una convention dall’iPhone o scaricane una qui.",
    retry: "Riprova"
  )

  private static let nl = WatchLibraryStrings(
    language: .nl,
    myConventions: "Mijn conventies",
    automatic: "Automatisch",
    automaticHint: "Toon de volgende conventie van je iPhone.",
    showOnWatch: "Toon op Watch",
    showingNow: "Nu zichtbaar",
    fromPhone: "Van iPhone",
    onWatch: "Op deze Watch",
    findConvention: "Zoek een conventie",
    download: "Programma downloaden",
    refresh: "Zoek naar updates",
    allEvents: "Alle evenementen",
    save: "Bewaar op Watch",
    remove: "Uit plan verwijderen",
    deleteDownload: "Download verwijderen",
    downloadHint: "Het programma en je keuzes blijven alleen op deze Watch.",
    offline: "Geen verbinding. Probeer het opnieuw zodra je online bent.",
    noConventions: "Geen conventies beschikbaar.",
    noEvents: "Er zijn nog geen evenementen gepubliceerd.",
    stored: "Offline beschikbaar",
    loading: "Laden…",
    updated: "Bijgewerkt",
    storageError: "Opslaan mislukt. Probeer het opnieuw.",
    deleteHint: "Het programma en de bewaarde evenementen verdwijnen van deze Watch.",
    noPlan: "Bewaar evenementen uit het programma om ze hier te zien.",
    chooseHint: "Kies een conventie van je iPhone of download er hier een.",
    retry: "Opnieuw proberen"
  )

  private static let ms = WatchLibraryStrings(
    language: .ms,
    myConventions: "Konvensyen saya",
    automatic: "Automatik",
    automaticHint: "Papar konvensyen seterusnya daripada iPhone anda.",
    showOnWatch: "Papar pada jam",
    showingNow: "Sedang dipaparkan",
    fromPhone: "Daripada iPhone",
    onWatch: "Pada jam ini",
    findConvention: "Cari konvensyen",
    download: "Muat turun jadual",
    refresh: "Semak kemas kini",
    allEvents: "Semua acara",
    save: "Simpan pada jam",
    remove: "Keluarkan daripada pelan",
    deleteDownload: "Padam muat turun",
    downloadHint: "Jadual dan pilihan anda disimpan pada jam ini sahaja.",
    offline: "Tiada sambungan. Cuba lagi apabila anda dalam talian.",
    noConventions: "Tiada konvensyen tersedia.",
    noEvents: "Belum ada acara diterbitkan.",
    stored: "Tersedia di luar talian",
    loading: "Memuatkan…",
    updated: "Terkini",
    storageError: "Gagal menyimpan. Cuba lagi.",
    deleteHint: "Jadual dan acara yang disimpan akan dipadam daripada jam ini.",
    noPlan: "Simpan acara daripada jadual untuk melihatnya di sini.",
    chooseHint: "Pilih konvensyen daripada iPhone anda atau muat turun di sini.",
    retry: "Cuba lagi"
  )

  private static let sv = WatchLibraryStrings(
    language: .sv,
    myConventions: "Mina konvent",
    automatic: "Automatiskt",
    automaticHint: "Visa nästa konvent från din iPhone.",
    showOnWatch: "Visa på klockan",
    showingNow: "Visas nu",
    fromPhone: "Från iPhone",
    onWatch: "På den här klockan",
    findConvention: "Hitta ett konvent",
    download: "Hämta schema",
    refresh: "Sök efter uppdateringar",
    allEvents: "Alla evenemang",
    save: "Spara på klockan",
    remove: "Ta bort från planen",
    deleteDownload: "Radera hämtningen",
    downloadHint: "Schemat och dina val sparas bara på den här klockan.",
    offline: "Ingen anslutning. Försök igen när du är online.",
    noConventions: "Inga konvent tillgängliga.",
    noEvents: "Inga evenemang har publicerats än.",
    stored: "Tillgängligt offline",
    loading: "Läser in…",
    updated: "Uppdaterat",
    storageError: "Kunde inte spara. Försök igen.",
    deleteHint: "Schemat och sparade evenemang tas bort från den här klockan.",
    noPlan: "Spara evenemang från schemat för att se dem här.",
    chooseHint: "Välj ett konvent från din iPhone eller hämta ett här.",
    retry: "Försök igen"
  )

  private static let da = WatchLibraryStrings(
    language: .da,
    myConventions: "Mine konventer",
    automatic: "Automatisk",
    automaticHint: "Vis det næste konvent fra din iPhone.",
    showOnWatch: "Vis på uret",
    showingNow: "Vises nu",
    fromPhone: "Fra iPhone",
    onWatch: "På dette ur",
    findConvention: "Find et konvent",
    download: "Download program",
    refresh: "Søg efter opdateringer",
    allEvents: "Alle begivenheder",
    save: "Gem på uret",
    remove: "Fjern fra planen",
    deleteDownload: "Slet download",
    downloadHint: "Programmet og dine valg gemmes kun på dette ur.",
    offline: "Ingen forbindelse. Prøv igen, når du er online.",
    noConventions: "Ingen tilgængelige konventer.",
    noEvents: "Ingen begivenheder er offentliggjort endnu.",
    stored: "Tilgængeligt offline",
    loading: "Indlæser…",
    updated: "Opdateret",
    storageError: "Kunne ikke gemme. Prøv igen.",
    deleteHint: "Programmet og de gemte begivenheder fjernes fra dette ur.",
    noPlan: "Gem begivenheder fra programmet for at se dem her.",
    chooseHint: "Vælg et konvent fra din iPhone, eller download et her.",
    retry: "Prøv igen"
  )

  private static let nb = WatchLibraryStrings(
    language: .nb,
    myConventions: "Mine konventer",
    automatic: "Automatisk",
    automaticHint: "Vis neste konvent fra iPhonen din.",
    showOnWatch: "Vis på klokken",
    showingNow: "Vises nå",
    fromPhone: "Fra iPhone",
    onWatch: "På denne klokken",
    findConvention: "Finn et konvent",
    download: "Last ned program",
    refresh: "Se etter oppdateringer",
    allEvents: "Alle hendelser",
    save: "Lagre på klokken",
    remove: "Fjern fra planen",
    deleteDownload: "Slett nedlasting",
    downloadHint: "Programmet og valgene dine lagres bare på denne klokken.",
    offline: "Ingen forbindelse. Prøv igjen når du er på nett.",
    noConventions: "Ingen tilgjengelige konventer.",
    noEvents: "Ingen hendelser er publisert ennå.",
    stored: "Tilgjengelig uten nett",
    loading: "Laster inn…",
    updated: "Oppdatert",
    storageError: "Kunne ikke lagre. Prøv igjen.",
    deleteHint: "Programmet og lagrede hendelser fjernes fra denne klokken.",
    noPlan: "Lagre hendelser fra programmet for å se dem her.",
    chooseHint: "Velg et konvent fra iPhonen din, eller last ned et her.",
    retry: "Prøv igjen"
  )

  private static let fi = WatchLibraryStrings(
    language: .fi,
    myConventions: "Omat conit",
    automatic: "Automaattinen",
    automaticHint: "Näytä seuraava con iPhonesta.",
    showOnWatch: "Näytä kellossa",
    showingNow: "Nyt näytössä",
    fromPhone: "iPhonesta",
    onWatch: "Tässä kellossa",
    findConvention: "Etsi con",
    download: "Lataa ohjelma",
    refresh: "Tarkista päivitykset",
    allEvents: "Kaikki tapahtumat",
    save: "Tallenna kelloon",
    remove: "Poista suunnitelmasta",
    deleteDownload: "Poista lataus",
    downloadHint: "Ohjelma ja valintasi tallentuvat vain tähän kelloon.",
    offline: "Ei yhteyttä. Yritä uudelleen, kun olet verkossa.",
    noConventions: "Ei saatavilla olevia coneja.",
    noEvents: "Tapahtumia ei ole vielä julkaistu.",
    stored: "Käytettävissä offline",
    loading: "Ladataan…",
    updated: "Ajan tasalla",
    storageError: "Tallennus epäonnistui. Yritä uudelleen.",
    deleteHint: "Ohjelma ja tallennetut tapahtumat poistuvat tästä kellosta.",
    noPlan: "Tallenna tapahtumia ohjelmasta, niin näet ne täällä.",
    chooseHint: "Valitse con iPhonesta tai lataa se täältä.",
    retry: "Yritä uudelleen"
  )

  private static let cs = WatchLibraryStrings(
    language: .cs,
    myConventions: "Moje cony",
    automatic: "Automaticky",
    automaticHint: "Zobrazí příští con z iPhonu.",
    showOnWatch: "Zobrazit na hodinkách",
    showingNow: "Právě zobrazeno",
    fromPhone: "Z iPhonu",
    onWatch: "Na těchto hodinkách",
    findConvention: "Najít con",
    download: "Stáhnout program",
    refresh: "Zjistit aktualizace",
    allEvents: "Všechny události",
    save: "Uložit do hodinek",
    remove: "Odebrat z plánu",
    deleteDownload: "Smazat stažený program",
    downloadHint: "Program a tvůj výběr zůstanou jen v těchto hodinkách.",
    offline: "Bez připojení. Zkus to znovu, až budeš online.",
    noConventions: "Žádné cony nejsou k dispozici.",
    noEvents: "Zatím nejsou zveřejněné žádné události.",
    stored: "K dispozici offline",
    loading: "Načítání…",
    updated: "Aktuální",
    storageError: "Uložení se nezdařilo. Zkus to znovu.",
    deleteHint: "Z těchto hodinek se smažou program i uložené události.",
    noPlan: "Ulož si události z programu a uvidíš je tady.",
    chooseHint: "Vyber con z iPhonu nebo si ho stáhni tady.",
    retry: "Zkusit znovu"
  )

  private static let hu = WatchLibraryStrings(
    language: .hu,
    myConventions: "Saját conok",
    automatic: "Automatikus",
    automaticHint: "Az iPhone-on lévő következő cont mutatja.",
    showOnWatch: "Megjelenítés az órán",
    showingNow: "Most látható",
    fromPhone: "iPhone-ról",
    onWatch: "Ezen az órán",
    findConvention: "Con keresése",
    download: "Program letöltése",
    refresh: "Frissítések keresése",
    allEvents: "Minden esemény",
    save: "Mentés az órára",
    remove: "Eltávolítás a tervből",
    deleteDownload: "Letöltés törlése",
    downloadHint: "A program és a választásaid csak ezen az órán maradnak.",
    offline: "Nincs kapcsolat. Próbáld újra, ha már van internet.",
    noConventions: "Nincs elérhető con.",
    noEvents: "Még nincs közzétett esemény.",
    stored: "Offline is elérhető",
    loading: "Betöltés…",
    updated: "Naprakész",
    storageError: "A mentés sikertelen. Próbáld újra.",
    deleteHint: "A program és a mentett események törlődnek erről az óráról.",
    noPlan: "Ments eseményeket a programból, hogy itt lásd őket.",
    chooseHint: "Válassz egy cont az iPhone-odról, vagy tölts le egyet itt.",
    retry: "Újra"
  )

  private static let uk = WatchLibraryStrings(
    language: .uk,
    myConventions: "Мої конвенти",
    automatic: "Автоматично",
    automaticHint: "Показувати наступний конвент з iPhone.",
    showOnWatch: "Показати на годиннику",
    showingNow: "Зараз на екрані",
    fromPhone: "З iPhone",
    onWatch: "На цьому годиннику",
    findConvention: "Знайти конвент",
    download: "Завантажити розклад",
    refresh: "Перевірити оновлення",
    allEvents: "Усі події",
    save: "Зберегти на годиннику",
    remove: "Прибрати з плану",
    deleteDownload: "Видалити завантаження",
    downloadHint: "Розклад і вибрані події зберігаються лише на цьому годиннику.",
    offline: "Немає зв’язку. Спробуйте ще раз, коли з’явиться інтернет.",
    noConventions: "Немає доступних конвентів.",
    noEvents: "Події ще не опубліковано.",
    stored: "Доступно офлайн",
    loading: "Завантаження…",
    updated: "Розклад актуальний",
    storageError: "Не вдалося зберегти. Спробуйте ще раз.",
    deleteHint: "Розклад і збережені події буде видалено з цього годинника.",
    noPlan: "Збережіть події з розкладу, щоб бачити їх тут.",
    chooseHint: "Виберіть конвент з iPhone або завантажте його тут.",
    retry: "Повторити"
  )

  private static let ru = WatchLibraryStrings(
    language: .ru,
    myConventions: "Мои конвенты",
    automatic: "Автоматически",
    automaticHint: "Показывать следующий конвент с iPhone.",
    showOnWatch: "Показать на часах",
    showingNow: "Сейчас на экране",
    fromPhone: "С iPhone",
    onWatch: "На этих часах",
    findConvention: "Найти конвент",
    download: "Скачать расписание",
    refresh: "Проверить обновления",
    allEvents: "Все события",
    save: "Сохранить на часах",
    remove: "Убрать из плана",
    deleteDownload: "Удалить загрузку",
    downloadHint: "Расписание и выбранные события останутся только на этих часах.",
    offline: "Нет связи. Повторите попытку, когда появится интернет.",
    noConventions: "Нет доступных конвентов.",
    noEvents: "События ещё не опубликованы.",
    stored: "Доступно офлайн",
    loading: "Загрузка…",
    updated: "Расписание актуально",
    storageError: "Не удалось сохранить. Попробуйте ещё раз.",
    deleteHint: "С этих часов удалятся расписание и сохранённые события.",
    noPlan: "Сохраните события из расписания, чтобы видеть их здесь.",
    chooseHint: "Выберите конвент с iPhone или скачайте его здесь.",
    retry: "Повторить"
  )
}

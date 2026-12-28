// Spoken answers in the languages the readers in spokenDetails.ts don't know themselves. The words
// that matter are put into English and everything else is dropped, so one set of rules reads them
// all and an unknown sentence comes out empty: Zouza then asks again instead of guessing.
// Machine-written: have native speakers review it together with the translations.
import { latinDigits } from "./amounts.ts";

const ENGLISH = {
  yes: "yes",
  no: "no",
  none: "there is no",
  skip: "skip",
  next: "next",
  draft: "draft",
  questions: "questions",
  publish: "publish",
  private: "private",
  shared: "shared",
  public: "public",
  month: "per month",
  year: "per year",
  use: "per use",
  months: "months",
  years: "years",
  percent: "%",
  all: "all",
  thousand: "thousand",
  million: "million",
  pool: "pool",
  sea: "sea",
  terrace: "terrace",
  garden: "garden",
  furnished: "furnished",
  parking: "parking",
  long: "long",
  holiday: "holiday",
  rent: "rent",
  sale: "sale",
  rto: "rent to own",
} as const;
type Word = keyof typeof ENGLISH;

/** The numbers in `n`, in this order. */
const COUNTS = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 12];

/** Variants separated by "|"; "*" stands for any ending. `n`: 0 to 10 and 12, separated by ";". */
type Words = Record<Word, string> & { n: string };

const WORDS: Record<string, Words> = {
  ca: {
    yes: "sí|si|d'acord|correcte|exacte|és clar", no: "no|cap|sense|gens|res", none: "no hi ha|no tenim|no en té|no en tenim", skip: "saltar|salta|omet*|no ho sé|més tard", next: "següent|continua|continuar|endavant|fet", draft: "esborrany", questions: "pregunt*|respost*", publish: "publica*",
    private: "privat|privada", shared: "compartit|compartida|comunitari|comunitària|comunitat|veïns|residents", public: "públic|pública", month: "al mes|per mes|cada mes|mensual*", year: "a l'any|per any|cada any|anual*", use: "per ús|per visita|cada vegada|cada cop", months: "mes|mesos", years: "any|anys", percent: "per cent", all: "tot|tota|totalitat", thousand: "mil", million: "milió|milions",
    pool: "piscina", sea: "mar", terrace: "terrassa|balcó", garden: "jardí", furnished: "moblat|moblada", parking: "aparcament|garatge|pàrquing", long: "llarg|llarga|llarga durada|habitual", holiday: "vacances|vacacional|curta|temporada", rent: "llogar|lloguer", sale: "vendre|venda", rto: "lloguer amb opció de compra",
    n: "zero;un|una;dos|dues;tres;quatre;cinc;sis;set;vuit;nou;deu;dotze",
  },
  fr: {
    yes: "oui|ouais|d'accord|exact|exactement|c'est ça|correct|bien sûr", no: "non|pas|aucun|aucune|rien|sans", none: "il n'y a pas|il n'y en a pas|nous n'avons pas|je n'ai pas|on n'a pas", skip: "passer|passe|sauter|je ne sais pas|je sais pas|aucune idée|plus tard", next: "suivant|suivante|continuer|continue|terminé|fini", draft: "brouillon", questions: "question|questions|réponse|réponses", publish: "publi*|mettre en ligne",
    private: "privé|privée|privatif|privative", shared: "partagé|partagée|commun|commune|copropriété|résidents|voisins", public: "public|publique", month: "par mois|chaque mois|mensuel*", year: "par an|chaque année|annuel*", use: "par utilisation|par visite|par séance|à chaque fois", months: "mois", years: "an|ans|année|années", percent: "pour cent|pourcent", all: "tout|toute|totalité|intégralité", thousand: "mille", million: "million|millions",
    pool: "piscine", sea: "mer", terrace: "terrasse|balcon", garden: "jardin", furnished: "meublé|meublée", parking: "parking|garage", long: "long|longue|longue durée|à l'année", holiday: "vacances|courte|courte durée|saisonnier|saisonnière", rent: "louer|location|loyer", sale: "vendre|vente", rto: "location-vente|location avec option d'achat|location accession",
    n: "zéro;un|une;deux;trois;quatre;cinq;six;sept;huit;neuf;dix;douze",
  },
  it: {
    yes: "sì|si|certo|esatto|giusto|corretto|d'accordo|va bene", no: "no|non|nessuno|nessuna|nessun|niente|nulla|senza", none: "non c'è|non ci sono|non abbiamo|non ne ha", skip: "salta|saltare|non lo so|non so|più tardi", next: "avanti|continua|continuare|prosegui|prossimo|prossima|fatto|finito", draft: "bozza", questions: "domanda|domande|risposta|risposte", publish: "pubblic*",
    private: "privato|privata", shared: "condiviso|condivisa|comune|condominiale|condominio|residenti|vicini", public: "pubblico|pubblica", month: "al mese|ogni mese|mensile|mensili", year: "all'anno|ogni anno|annuale|annuali", use: "a uso|per uso|a visita|ogni volta|a ingresso", months: "mese|mesi|mensilità", years: "anno|anni", percent: "per cento|percento", all: "tutto|tutta|intero|intera", thousand: "mila|mille", million: "milione|milioni",
    pool: "piscina", sea: "mare", terrace: "terrazza|terrazzo|balcone", garden: "giardino", furnished: "arredato|arredata|ammobiliato", parking: "parcheggio|garage|posto auto|box", long: "lungo|lunga|lungo termine", holiday: "vacanza|vacanze|breve|brevi|turistico", rent: "affitto|affittare|affitta", sale: "vendere|vendita|vendo", rto: "affitto con riscatto|affitto a riscatto|rent to buy",
    n: "zero;un|uno|una;due;tre;quattro;cinque;sei;sette;otto;nove;dieci;dodici",
  },
  pt: {
    yes: "sim|claro|certo|exato|correto|está bem", no: "não|nenhum|nenhuma|nada|sem", none: "não há|não tem|não temos|não existe", skip: "saltar|salta|passar|não sei|mais tarde", next: "seguinte|próximo|próxima|continuar|continua|avançar|pronto|feito", draft: "rascunho", questions: "pergunta|perguntas|resposta|respostas", publish: "public*",
    private: "privado|privada|privativo|privativa", shared: "partilhado|partilhada|compartilhado|compartilhada|comum|condomínio|moradores|residentes|vizinhos", public: "público|pública", month: "por mês|ao mês|cada mês|mensal|mensais", year: "por ano|ao ano|cada ano|anual|anuais", use: "por utilização|por uso|por visita|cada vez", months: "mês|meses", years: "ano|anos", percent: "por cento|porcento", all: "tudo|toda|todo|totalidade", thousand: "mil", million: "milhão|milhões",
    pool: "piscina", sea: "mar", terrace: "terraço|varanda", garden: "jardim", furnished: "mobilado|mobilada|mobiliado|mobiliada", parking: "estacionamento|garagem", long: "longo|longa|longa duração", holiday: "férias|curto|curta|temporada", rent: "arrendar|arrendamento|alugar|aluguer|aluguel|renda", sale: "vender|venda", rto: "arrendamento com opção de compra|aluguel com opção de compra",
    n: "zero;um|uma;dois|duas;três;quatro;cinco;seis;sete;oito;nove;dez;doze",
  },
  nl: {
    yes: "ja|jawel|klopt|juist|correct|prima|oké", no: "nee|niet|geen|niks|niets|zonder", none: "er is geen|er zijn geen|we hebben geen|ik heb geen", skip: "overslaan|sla over|weet ik niet|weet het niet|geen idee|later", next: "volgende|verder|doorgaan|klaar", draft: "concept", questions: "vraag|vragen|antwoord|antwoorden", publish: "publice*|plaatsen",
    private: "privé|eigen", shared: "gedeeld|gedeelde|gemeenschappelijk|gemeenschappelijke|bewoners|buren|vve", public: "openbaar|openbare|publiek", month: "per maand|elke maand|maandelijks*", year: "per jaar|elk jaar|jaarlijks*", use: "per gebruik|per bezoek|per keer", months: "maand|maanden", years: "jaar|jaren", percent: "procent", all: "alles|volledig|volledige|hele", thousand: "duizend", million: "miljoen",
    pool: "zwembad", sea: "zee|zeezicht", terrace: "terras|balkon", garden: "tuin", furnished: "gemeubileerd|gemeubileerde", parking: "parkeerplaats|parkeren|garage", long: "lang|lange|langdurig|langdurige", holiday: "vakantie|kort|korte|tijdelijk", rent: "huur|verhuren|huren", sale: "verkoop|verkopen", rto: "huurkoop|huren met koopoptie",
    n: "nul;een|één|eén;twee;drie;vier;vijf;zes;zeven;acht;negen;tien;twaalf",
  },
  sv: {
    yes: "ja|japp|jo|stämmer|rätt|precis|okej", no: "nej|inte|ingen|inget|inga|utan", none: "det finns ingen|det finns inget|det finns inga|vi har ingen", skip: "hoppa över|vet inte|ingen aning|senare", next: "nästa|fortsätt|vidare|klar|klart", draft: "utkast", questions: "fråga|frågor|svar", publish: "publicer*",
    private: "privat|privata|egen", shared: "delad|delat|gemensam|gemensamt|gemensamma|boende|grannar|föreningen", public: "offentlig|offentligt|allmän|allmänt|allmänheten", month: "per månad|i månaden|varje månad|månadsvis", year: "per år|om året|varje år|årligen", use: "per gång|per besök|varje gång", months: "månad|månader|månadshyror", years: "år", percent: "procent", all: "allt|hela|alltihop", thousand: "tusen", million: "miljon|miljoner",
    pool: "pool|poolen|simbassäng", sea: "hav|havet|havsutsikt", terrace: "terrass|balkong|uteplats", garden: "trädgård", furnished: "möblerad|möblerat", parking: "parkering|garage|parkeringsplats", long: "lång|långt|långtid|tillsvidare", holiday: "semester|kort|korttid", rent: "hyra|hyra ut|uthyrning", sale: "sälja|försäljning", rto: "hyrköp|hyra med köpoption",
    n: "noll;en|ett;två;tre;fyra;fem;sex;sju;åtta;nio;tio;tolv",
  },
  da: {
    yes: "ja|jo|rigtigt|korrekt|præcis|okay", no: "nej|ikke|ingen|intet|uden", none: "der er ingen|der er ikke|vi har ingen|vi har ikke", skip: "spring over|ved ikke|det ved jeg ikke|ingen anelse|senere", next: "næste|fortsæt|videre|færdig", draft: "kladde|udkast", questions: "spørgsmål|svar", publish: "udgiv*|offentliggør*|publicer*",
    private: "privat|private|egen", shared: "delt|delte|fælles|beboere|beboerne|naboer", public: "offentlig|offentligt", month: "per måned|pr. måned|pr måned|om måneden|hver måned|månedlig*", year: "per år|pr. år|pr år|om året|hvert år|årlig*", use: "per gang|pr. gang|pr gang|pr. besøg|hver gang", months: "måned|måneder|måneders", years: "år", percent: "procent", all: "det hele|alt|hele", thousand: "tusind|tusinde", million: "million|millioner",
    pool: "pool|poolen|swimmingpool", sea: "hav|havet|havudsigt", terrace: "terrasse|altan|balkon", garden: "have", furnished: "møbleret|møblerede", parking: "parkering|garage|parkeringsplads", long: "lang|langt|langtidsleje", holiday: "ferie|kort|korttidsleje", rent: "leje|udleje|udlejning|husleje", sale: "sælge|salg", rto: "leje med købsret|leje til eje",
    n: "nul;en|et|én;to;tre;fire;fem;seks;syv;otte;ni;ti;tolv",
  },
  nb: {
    yes: "ja|jo|stemmer|riktig|korrekt|akkurat|ok", no: "nei|ikke|ingen|ingenting|uten", none: "det er ingen|det finnes ikke|det finnes ingen|vi har ingen|vi har ikke", skip: "hopp over|vet ikke|aner ikke|senere", next: "neste|fortsett|videre|ferdig", draft: "utkast|kladd", questions: "spørsmål|svar", publish: "publiser*",
    private: "privat|private|egen", shared: "delt|delte|felles|beboere|beboerne|naboer|sameiet", public: "offentlig|allmenn|allment", month: "per måned|i måneden|hver måned|månedlig*", year: "per år|i året|hvert år|årlig*", use: "per gang|per besøk|hver gang", months: "måned|måneder|måneders", years: "år", percent: "prosent", all: "alt|hele|alt sammen", thousand: "tusen", million: "million|millioner",
    pool: "basseng|svømmebasseng", sea: "sjø|sjøen|hav|havet|sjøutsikt|havutsikt", terrace: "terrasse|balkong|veranda", garden: "hage", furnished: "møblert|møblerte", parking: "parkering|garasje|parkeringsplass", long: "lang|langt|langtidsleie", holiday: "ferie|kort|korttidsleie", rent: "leie|leie ut|utleie|husleie", sale: "selge|salg", rto: "leie til eie|leie med kjøpsopsjon",
    n: "null;en|ett|én;to;tre;fire;fem;seks;sju|syv;åtte;ni;ti;tolv",
  },
  fi: {
    yes: "kyllä|joo|juu|oikein|totta|selvä", no: "ei|en|eivät|ilman", none: "ei ole|meillä ei ole|siellä ei ole", skip: "ohita|en tiedä|ei tietoa|myöhemmin", next: "seuraava|jatka|eteenpäin|valmis", draft: "luonnos*", questions: "kysymy*|vastau*", publish: "julkais*|julkaise",
    private: "yksityinen|yksityisessä|oma", shared: "yhteinen|yhteiskäyttöinen|jaettu|asukkaiden|asukkaat|taloyhtiön|taloyhtiö", public: "julkinen|kaikille avoin", month: "kuukaudessa|kuussa|joka kuukausi", year: "vuodessa|joka vuosi", use: "kerralta|kerta|käynniltä|joka kerta", months: "kuukausi|kuukautta|kuukauden", years: "vuosi|vuotta|vuoden", percent: "prosentti|prosenttia", all: "kaikki|koko|kokonaan", thousand: "tuhat|tuhatta", million: "miljoona|miljoonaa",
    pool: "uima-allas|uima-allasta|allas|allasta", sea: "meri|merinäköala|merinäköalaa|merelle", terrace: "terassi|terassia|parveke|parveketta", garden: "piha|pihaa|puutarha|puutarhaa", furnished: "kalustettu|kalustettuna", parking: "autopaikka|autopaikkaa|autotalli|autotallia|parkkipaikka", long: "pitkä|pitkäaikainen|pitkäaikaiseen|toistaiseksi", holiday: "loma|lomaan|lomakäyttöön|lyhyt|lyhytaikainen", rent: "vuokra|vuokrata|vuokralle|vuokraus", sale: "myydä|myynti|myyntiin", rto: "vuokraosto|osto-oikeus|vuokraus osto-optiolla",
    n: "nolla;yksi;kaksi;kolme;neljä;viisi;kuusi;seitsemän;kahdeksan;yhdeksän;kymmenen;kaksitoista",
  },
  pl: {
    yes: "tak|zgadza się|dokładnie|dobrze|jasne|zgoda", no: "nie|żaden|żadna|żadne|żadnych|nic|bez|brak", none: "nie ma|nie mamy", skip: "pomiń|pomin|nie wiem|później", next: "dalej|następny|następne|kontynuuj|gotowe", draft: "szkic*", questions: "pytani*|odpowied*", publish: "publikuj*|opublikuj*",
    private: "prywatn*", shared: "wspóln*|dzielon*|mieszkańc*|sąsiad*|wspólnot*", public: "publiczn*|ogólnodostępn*", month: "miesięcznie|na miesiąc|co miesiąc|za miesiąc", year: "rocznie|na rok|co rok|za rok", use: "za użycie|za wejście|za wizytę|za każdym razem", months: "miesiąc|miesiące|miesięcy", years: "rok|lata|lat", percent: "procent|procenta|procentów", all: "całość|cały|cała|wszystko", thousand: "tysiąc|tysiące|tysięcy", million: "milion|miliony|milionów",
    pool: "basen|basenu|basenem", sea: "morze|morza", terrace: "taras|tarasu|balkon|balkonu", garden: "ogród|ogrodu|ogródek", furnished: "umeblowan*", parking: "parking|parkingu|garaż|garażu|miejsce parkingowe", long: "długoterminow*|długi|na stałe", holiday: "wakac*|krótkoterminow*|krótki", rent: "wynajem|wynająć|wynajmu|czynsz", sale: "sprzedaż|sprzedać|sprzedam", rto: "najem z opcją wykupu|wynajem z opcją wykupu|najem z dojściem do własności",
    n: "zero;jeden|jedna|jedno;dwa|dwie|dwoje;trzy|troje;cztery|czworo;pięć|pięcioro;sześć;siedem;osiem;dziewięć;dziesięć;dwanaście",
  },
  cs: {
    yes: "ano|jo|jasně|správně|přesně|souhlasí|dobře", no: "ne|není|žádný|žádná|žádné|nic|bez", none: "není tam|není tu|nemáme|nejsou", skip: "přeskočit|přeskoč|nevím|později", next: "dále|dál|další|pokračovat|pokračuj|hotovo", draft: "koncept*", questions: "otázk*|odpověd*", publish: "zveřejn*|publik*",
    private: "soukrom*|vlastní", shared: "společn*|sdílen*|obyvatel*|soused*|rezident*", public: "veřejn*", month: "měsíčně|za měsíc|každý měsíc", year: "ročně|za rok|každý rok", use: "za použití|za vstup|za návštěvu|pokaždé", months: "měsíc|měsíce|měsíců", years: "rok|roky|let", percent: "procent|procenta|procento", all: "všechno|vše|celé|celá|celou", thousand: "tisíc|tisíce", million: "milion|miliony|milionů",
    pool: "bazén|bazénu|bazénem", sea: "moře", terrace: "terasa|terasu|balkon|balkón", garden: "zahrada|zahradu|zahrady", furnished: "zařízen*|vybaven*", parking: "parkování|garáž|parkovací místo|garážové stání", long: "dlouhodob*|dlouhý", holiday: "dovolen*|krátkodob*|rekreač*", rent: "pronájem|pronajmout|nájem|nájemné", sale: "prodej|prodat", rto: "nájem s možností odkupu|pronájem s následným odkupem",
    n: "nula;jeden|jedna|jedno;dva|dvě;tři;čtyři;pět;šest;sedm;osm;devět;deset;dvanáct",
  },
  ro: {
    yes: "da|corect|exact|sigur|bine|așa e", no: "nu|niciun|nicio|niciuna|nimic|fără", none: "nu există|nu avem|nu are", skip: "omite|sari peste|sari|nu știu|mai târziu", next: "continuă|următorul|următoarea|mai departe|gata", draft: "ciornă|ciorna", questions: "întrebare|întrebări|răspuns|răspunsuri", publish: "public|publică|publicați|publicare",
    private: "privat|privată|propriu|proprie", shared: "comun|comună|partajat|partajată|împărțit|rezidenți|locatari|vecini", public: "deschis publicului|publicul larg|pentru public", month: "pe lună|lunar|în fiecare lună", year: "pe an|anual|în fiecare an", use: "pe utilizare|pe vizită|de fiecare dată", months: "lună|luni", years: "an|ani", percent: "la sută|procente", all: "tot|toată|integral|totul", thousand: "mie|mii", million: "milion|milioane",
    pool: "piscină|piscina", sea: "mare|marea", terrace: "terasă|terasa|balcon", garden: "grădină|grădina", furnished: "mobilat|mobilată", parking: "parcare|garaj|loc de parcare", long: "termen lung|lung|lungă", holiday: "vacanță|concediu|termen scurt|scurt|scurtă", rent: "închiriere|închiriez|închiria|chirie", sale: "vânzare|vinde|vând", rto: "închiriere cu opțiune de cumpărare|închiriere cu opțiunea de cumpărare",
    n: "zero;unu|una|un|o;doi|două;trei;patru;cinci;șase;șapte;opt;nouă;zece;doisprezece|douăsprezece",
  },
  ru: {
    yes: "да|ага|верно|правильно|точно|хорошо|конечно", no: "нет|не|никакой|никакого|никаких|ничего|без", none: "нету|у нас нет|там нет", skip: "пропустить|пропусти|пропустите|не знаю|позже", next: "дальше|далее|следующий|следующее|продолжить|продолжай|готово", draft: "черновик*", questions: "вопрос*|ответ*", publish: "опубликовать|опубликуй|опубликуйте|публикуй|публикуйте|публиковать",
    private: "личн*|частн*|собственн*|приватн*", shared: "общ*|совместн*|жильцы|жильцов|жителей|жители|сосед*|резидент*", public: "публичн*|общедоступн*|открыт для всех", month: "в месяц|ежемесячно|каждый месяц|за месяц", year: "в год|ежегодно|каждый год|за год", use: "за посещение|за раз|каждый раз|за использование", months: "месяц|месяца|месяцев", years: "год|года|лет", percent: "процент|процента|процентов", all: "всё|все|вся|всю|полностью", thousand: "тысяча|тысячи|тысяч", million: "миллион|миллиона|миллионов",
    pool: "бассейн*", sea: "море|моря|морем", terrace: "терраса|террасу|террасы|балкон*", garden: "сад|сада|садом", furnished: "меблирован*|с мебелью", parking: "парковка|парковку|парковки|гараж*|паркинг", long: "долгосрочн*|длительн*|надолго", holiday: "отпуск*|краткосрочн*|посуточно|отдых*", rent: "сдать|сдаю|аренда|аренду|арендная", sale: "продать|продажа|продажу|продаю", rto: "аренда с выкупом|аренда с правом выкупа",
    n: "ноль;один|одна|одно;два|две|двое;три|трое;четыре|четверо;пять|пятеро;шесть;семь;восемь;девять;десять;двенадцать",
  },
  uk: {
    yes: "так|вірно|правильно|точно|добре|звісно|ага", no: "ні|не|немає|жодного|жодної|жодних|нічого|без", none: "у нас немає|там немає|нема", skip: "пропустити|пропусти|пропустіть|не знаю|пізніше", next: "далі|наступне|наступний|продовжити|продовжуй|готово", draft: "чернетк*", questions: "питан*|запитан*|відповід*", publish: "опублікувати|опублікуй|опублікуйте|публікуй|публікуйте|публікувати",
    private: "приватн*|власн*|особист*", shared: "спільн*|мешканц*|мешканців|сусід*|резидент*", public: "публічн*|громадськ*|загальнодоступн*", month: "на місяць|щомісяця|щомісячно|за місяць", year: "на рік|щороку|щорічно|за рік", use: "за відвідування|за раз|щоразу|за використання", months: "місяць|місяці|місяців", years: "рік|роки|років", percent: "відсоток|відсотки|відсотків", all: "все|усе|вся|всю|повністю", thousand: "тисяча|тисячі|тисяч", million: "мільйон|мільйони|мільйонів",
    pool: "басейн*", sea: "море|моря|морем", terrace: "тераса|терасу|тераси|балкон*", garden: "сад|саду|садом", furnished: "мебльован*|з меблями", parking: "паркування|парковка|парковку|гараж*|паркомісце", long: "довгостроков*|тривал*|надовго", holiday: "відпустк*|короткостроков*|подобово|відпочин*", rent: "здати|здаю|оренда|оренду|орендна", sale: "продати|продаж|продаю", rto: "оренда з викупом|оренда з правом викупу",
    n: "нуль;один|одна|одне;два|дві|двоє;три|троє;чотири|четверо;п'ять|п’ять|п'ятеро;шість;сім;вісім;дев'ять|дев’ять;десять;дванадцять",
  },
  el: {
    yes: "ναι|σωστά|σωστό|ακριβώς|βέβαια|εντάξει", no: "όχι|δεν|κανένα|καμία|κανένας|κανέναν|τίποτα|χωρίς", none: "δεν υπάρχει|δεν υπάρχουν|δεν έχουμε|δεν έχει", skip: "παράλειψη|παράλειψε|δεν ξέρω|αργότερα", next: "επόμενο|επόμενη|συνέχεια|συνέχισε|έτοιμο|τέλος", draft: "πρόχειρο", questions: "ερώτηση|ερωτήσεις|απάντηση|απαντήσεις", publish: "δημοσίευ*",
    private: "ιδιωτικ*", shared: "κοινόχρηστ*|κοιν*|κάτοικοι|ένοικοι|ενοίκους|γείτονες", public: "δημόσι*", month: "τον μήνα|το μήνα|κάθε μήνα|μηνιαί*|μηνιαίως", year: "τον χρόνο|το χρόνο|κάθε χρόνο|ετήσι*|ετησίως", use: "ανά χρήση|ανά επίσκεψη|κάθε φορά|τη φορά", months: "μήνας|μήνα|μήνες|μηνών", years: "έτος|έτη|χρόνια|χρόνος|χρόνο", percent: "τοις εκατό|τα εκατό", all: "όλο|όλη|όλα|ολόκληρο", thousand: "χίλια|χιλιάδες", million: "εκατομμύριο|εκατομμύρια",
    pool: "πισίνα|πισίνας", sea: "θάλασσα|θάλασσας", terrace: "βεράντα|μπαλκόνι|ταράτσα", garden: "κήπος|κήπο|κήπου", furnished: "επιπλωμέν*", parking: "πάρκινγκ|γκαράζ|στάθμευση|στάθμευσης", long: "μακροχρόνι*|μεγάλη διάρκεια", holiday: "διακοπές|βραχυχρόνι*|βραχυπρόθεσμ*", rent: "ενοίκιο|ενοικίαση|ενοικιάσω|νοικιάσω|μίσθωση", sale: "πώληση|πουλήσω|πωλείται", rto: "ενοικίαση με δικαίωμα αγοράς|μίσθωση με δικαίωμα αγοράς",
    n: "μηδέν;ένα|μία|μια|ένας;δύο|δυο;τρία|τρεις;τέσσερα|τέσσερις;πέντε;έξι;επτά|εφτά;οκτώ|οχτώ;εννέα|εννιά;δέκα;δώδεκα",
  },
  tr: {
    yes: "evet|doğru|tamam|aynen|tabii", no: "hayır|değil|yok|hiç|hiçbiri", none: "bulunmuyor|yoktur", skip: "geç|atla|bilmiyorum|emin değilim|daha sonra", next: "sonraki|devam|devam et|ileri|bitti|hazır", draft: "taslak|taslağı", questions: "soru|sorular|soruları|cevap|cevaplar|yanıt|yanıtlar", publish: "yayınla|yayımla|yayınlayın|yayımlayın",
    private: "özel", shared: "ortak|paylaşımlı|sakinler|sakinlere|komşular|site sakinleri", public: "halka açık|herkese açık|kamuya açık", month: "aylık|ayda|her ay", year: "yıllık|yılda|her yıl", use: "her kullanım|kullanım başına|giriş başına|her seferinde", months: "ay", years: "yıl|sene", percent: "yüzde", all: "tamamı|hepsi|tümü", thousand: "bin", million: "milyon",
    pool: "havuz|havuzu", sea: "deniz|deniz manzarası|deniz manzaralı", terrace: "teras|terası|balkon|balkonu", garden: "bahçe|bahçesi", furnished: "eşyalı|mobilyalı", parking: "otopark|otoparkı|garaj|garajı", long: "uzun|uzun süreli|uzun dönem", holiday: "tatil|kısa|kısa süreli|günlük", rent: "kiralık|kiraya|kira|kiralamak", sale: "satılık|satmak|satış", rto: "satın alma opsiyonlu kiralama|satın alma seçenekli kira",
    n: "sıfır;bir;iki;üç;dört;beş;altı;yedi;sekiz;dokuz;on;on iki",
  },
  ar: {
    yes: "نعم|أجل|ايوه|أيوه|صحيح|تمام|بالضبط|موافق", no: "لا|ليس|ليست|لم|بدون|بلا|غير", none: "لا يوجد|لا توجد|ليس لدينا|ما في|لا شيء|لا أحد", skip: "تخطي|تخطى|تخطّي|تخط|تجاوز|لا أعرف|لا أعلم|لاحقًا|لاحقا", next: "التالي|التالية|تابع|استمر|متابعة|انتهيت", draft: "مسودة|مسوّدة|المسودة", questions: "سؤال|أسئلة|الأسئلة|إجابات|الإجابات", publish: "انشر|نشر|انشره|انشري|النشر",
    private: "خاص|خاصة|الخاص|خصوصي", shared: "مشترك|مشتركة|للسكان|السكان|الجيران|للمقيمين|المقيمين", public: "عام|عامة|للعامة|للجمهور|للجميع", month: "في الشهر|شهريًا|شهريا|كل شهر|بالشهر", year: "في السنة|سنويًا|سنويا|كل سنة|بالسنة", use: "لكل استخدام|لكل زيارة|كل مرة", months: "شهر|شهرًا|شهرا|أشهر|شهور|شهرين", years: "سنة|سنوات|سنين|سنتين", percent: "بالمئة|بالمائة|في المئة|في المائة", all: "كل|كله|كلها|كامل|بالكامل|الكل", thousand: "ألف|آلاف|الف", million: "مليون|ملايين",
    pool: "مسبح|المسبح|بركة سباحة", sea: "بحر|البحر|بحرية", terrace: "شرفة|تراس|بلكونة", garden: "حديقة|الحديقة", furnished: "مفروش|مفروشة|مؤثث|مؤثثة", parking: "موقف|موقف سيارات|مرآب|كراج|جراج", long: "طويل|طويلة|طويل الأمد|طويلة الأمد", holiday: "عطلة|إجازة|قصير|قصيرة|قصيرة الأمد", rent: "إيجار|للإيجار|تأجير|الإيجار", sale: "بيع|للبيع|البيع", rto: "إيجار مع خيار الشراء|إيجار منتهي بالتملك|الإيجار المنتهي بالتملك",
    n: "صفر;واحد|واحدة;اثنان|اثنين|اثنتان|اثنتين;ثلاثة|ثلاث;أربعة|أربع|اربعة;خمسة|خمس;ستة|ست;سبعة|سبع;ثمانية|ثمان|ثماني;تسعة|تسع;عشرة|عشر;اثنا عشر|اثنتا عشرة|اثني عشر",
  },
  fa: {
    yes: "بله|آره|درست|درسته|دقیقا|دقیقاً|باشه|موافقم", no: "نه|نیست|ندارد|نداره|هیچ|هیچی|هیچکدام|بدون", none: "وجود ندارد|نداریم", skip: "رد کن|رد شو|بگذر|رد|نمی‌دانم|نمی دانم|نمیدانم|نمی‌دونم|نمیدونم|بعدا|بعداً", next: "بعدی|ادامه|ادامه بده|برو جلو|تمام شد|تمام", draft: "پیش‌نویس|پیش نویس|پیشنویس", questions: "سؤال|سوال|سؤال‌ها|سوال‌ها|سوالات|سؤالات|پرسش‌ها|پاسخ‌ها", publish: "منتشر کن|منتشر|انتشار",
    private: "خصوصی|اختصاصی|شخصی", shared: "مشترک|اشتراکی|مشاع|ساکنان|ساکنین|همسایه‌ها|همسایگان", public: "عمومی|برای همه", month: "در ماه|ماهانه|ماهیانه|هر ماه|ماهی", year: "در سال|سالانه|سالیانه|هر سال|سالی", use: "هر بار|هر استفاده|برای هر بار|هر بازدید", months: "ماه", years: "سال", percent: "درصد", all: "همه|همه‌اش|تمامش|کل|کامل", thousand: "هزار", million: "میلیون",
    pool: "استخر", sea: "دریا", terrace: "تراس|بالکن", garden: "باغ|باغچه|حیاط", furnished: "مبله", parking: "پارکینگ|گاراژ", long: "بلندمدت|بلند مدت|طولانی", holiday: "تعطیلات|کوتاه‌مدت|کوتاه مدت|کوتاه", rent: "اجاره|کرایه", sale: "فروش|بفروشم", rto: "اجاره به شرط تملیک",
    n: "صفر;یک|یکی;دو|دوتا;سه|سه‌تا;چهار|چهارتا;پنج|پنج‌تا;شش|شیش;هفت;هشت;نه تا;ده;دوازده",
  },
  hi: {
    yes: "हाँ|हां|जी हाँ|जी हां|सही|ठीक|ठीक है|बिल्कुल", no: "नहीं|ना|मत|बिना|कुछ नहीं|कोई नहीं", none: "नहीं है|नहीं हैं", skip: "छोड़ो|छोड़ो|छोड़ें|छोड़ें|छोड़ दो|छोड़ दो|पता नहीं|मालूम नहीं|बाद में", next: "आगे|अगला|अगली|जारी रखें|हो गया", draft: "ड्राफ़्ट|ड्राफ्ट|ड्राफ़्ट|मसौदा", questions: "सवाल|सवालों|प्रश्न|जवाब", publish: "प्रकाशित|पब्लिश",
    private: "निजी|प्राइवेट", shared: "साझा|शेयर्ड|कॉमन|निवासियों|निवासी|पड़ोसी", public: "सार्वजनिक|पब्लिक|सबके लिए", month: "प्रति माह|हर महीने|महीने का|मासिक|प्रति महीना", year: "प्रति वर्ष|हर साल|सालाना|साल का", use: "हर बार|प्रति उपयोग|प्रति बार", months: "महीना|महीने|महीनों|माह", years: "साल|वर्ष|सालों", percent: "प्रतिशत|फ़ीसदी|फीसदी", all: "पूरा|पूरी|सब|सारा", thousand: "हज़ार|हजार|हज़ार", million: "मिलियन",
    pool: "पूल|स्विमिंग पूल|तरणताल", sea: "समुद्र|समुद्री", terrace: "छत|टेरेस|बालकनी", garden: "बगीचा|बाग|गार्डन", furnished: "फ़र्निश्ड|फर्निश्ड|फ़र्निश्ड|सुसज्जित", parking: "पार्किंग|गैराज", long: "लंबी|लंबे|लम्बे|लंबी अवधि", holiday: "छुट्टी|छुट्टियों|छुट्टियाँ|कम अवधि|छोटी अवधि", rent: "किराया|किराए|किराये", sale: "बेचना|बिक्री|बेचनी", rto: "किराए के साथ खरीदने का विकल्प",
    n: "शून्य;एक;दो;तीन;चार;पाँच|पांच;छह|छः|छे;सात;आठ;नौ;दस;बारह",
  },
  zh: {
    yes: "是的|是|对|好的|可以|没错|正确|允许", no: "没有|没|不|无|不是|不对|不可以|不允许", none: "没有这个|并没有", skip: "跳过|不知道|不清楚|不确定|以后再说", next: "下一步|下一个|继续|完成|好了", draft: "草稿", questions: "问题|回答", publish: "发布|发表",
    private: "私人|私有|专用|独用|自家", shared: "共用|共享|公用|住户|业主|居民|小区|邻居", public: "公共|对外开放|对公众开放|公众", month: "每个月|每月|一个月", year: "每年|一年", use: "每次|一次", months: "个月|月", years: "年", percent: "百分之", all: "全部|所有|全额", thousand: "千元", million: "百万",
    pool: "游泳池|泳池", sea: "海景|大海|海", terrace: "露台|阳台", garden: "花园|院子", furnished: "带家具|有家具|家具", parking: "停车位|车位|车库|停车", long: "长期|长租", holiday: "短期|短租|度假|假期", rent: "出租|租金|租", sale: "出售|卖", rto: "先租后买|以租代购|租购",
    n: "零;一个|一间|一室;两个|两间|两|二;三个|三间|三;四个|四间|四;五个|五间|五;六个|六间|六;七个|七;八个|八;九个|九;十个|十;十二个|十二",
  },
  ja: {
    yes: "はい|ええ|うん|そうです|合っています|合ってます|正しい|いいです|可能|大丈夫", no: "いいえ|違います|ちがいます|ない|なし|無し|ません|ではない|不可", none: "ありません|ないです", skip: "スキップ|飛ばして|わからない|分からない|わかりません|分かりません|あとで|後で", next: "次へ|次|続けて|続ける|進んで|完了", draft: "下書き", questions: "質問|回答", publish: "公開して|公開する|公開|掲載",
    private: "専用|個人用|プライベート|専有", shared: "共用|共有|居住者|住民|入居者|マンション内", public: "一般公開|誰でも|公共|一般の人", month: "毎月|月額|月々|月に|ひと月", year: "毎年|年額|年に|年間", use: "毎回|一回|1回|利用ごと", months: "か月|ヶ月|カ月|ヵ月|ヶ月分", years: "年", percent: "パーセント", all: "全部|全額|すべて|全て", thousand: "千円", million: "百万",
    pool: "プール", sea: "海|オーシャンビュー", terrace: "テラス|バルコニー|ベランダ", garden: "庭|ガーデン", furnished: "家具付き|家具つき", parking: "駐車場|ガレージ|車庫", long: "長期", holiday: "短期|休暇|バケーション|民泊", rent: "賃貸|貸す|貸したい|家賃", sale: "売却|売る|売りたい|販売", rto: "購入権付き賃貸|買取オプション付き賃貸",
    n: "ゼロ|零;一つ|ひとつ|一人;二つ|ふたつ|二人|二;三つ|みっつ|三人|三;四つ|よっつ|四人|四;五つ|いつつ|五人|五;六つ|六人|六;七つ|七人|七;八つ|八人|八;九つ|九人|九;十人|十;十二人|十二",
  },
  ko: {
    yes: "네|예|맞아요|맞습니다|그래요|응|좋아요|가능", no: "아니요|아니오|아니에요|아뇨|아니|없음|없어요|없습니다|안 돼요|안돼요|불가", none: "없는데요|존재하지 않", skip: "건너뛰기|건너뛰|넘어가|모르겠|몰라요|나중에", next: "다음|계속|완료|됐어요", draft: "임시 저장|임시저장|초안", questions: "질문|답변", publish: "게시|올려|공개해",
    private: "전용|개인|단독", shared: "공용|공유|공동|입주민|주민|이웃", public: "일반 공개|누구나|일반인|개방", month: "매달|매월|한 달에|월에|월세로", year: "매년|일 년에|연간|1년에", use: "매번|한 번에|이용할 때마다|회당|1회", months: "개월|달", years: "년", percent: "퍼센트|프로", all: "전부|전액|모두|다요", thousand: "천원", million: "백만",
    pool: "수영장", sea: "바다|오션뷰|바다 전망", terrace: "테라스|발코니|베란다", garden: "정원|마당", furnished: "가구 포함|가구가|가구", parking: "주차장|주차|차고", long: "장기", holiday: "단기|휴가|휴양", rent: "임대|월세|세를|렌트", sale: "매매|판매|팔", rto: "매수 선택권부 임대|임대 후 매수|임대 후 분양",
    n: "영|제로;하나|한 개|한 명;둘|두 개|두 명;셋|세 개|세 명;넷|네 개|네 명;다섯;여섯;일곱;여덟;아홉;열;열둘|열두",
  },
};

/** Written without spaces between words, so a word can start anywhere. */
const NO_SPACES = new Set(["zh", "ja", "ko"]);
/** "Pool none", "private is not": what is denied comes before the word that denies it. */
const DENIED_FIRST = new Set(["ja", "ko", "tr", "fa", "hi"]);
const DENIABLE = new Set<string>([ENGLISH.pool, ENGLISH.sea, ENGLISH.terrace, ENGLISH.garden, ENGLISH.furnished, ENGLISH.parking, ENGLISH.private, ENGLISH.shared, ENGLISH.public]);

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, (c) => (c === "*" ? "[\\p{L}\\p{M}]*" : `\\${c}`));
const readers = new Map<string, { find: RegExp; words: { test: RegExp; english: string; count?: number }[] }>();

function reader(locale: string) {
  const known = readers.get(locale);
  if (known) return known;
  const { n, ...table } = WORDS[locale];
  const variants = [
    ...Object.entries(table).flatMap(([word, list]) => list.split("|").map((v) => ({ v, english: ENGLISH[word as Word] as string, count: undefined as number | undefined }))),
    ...n.split(";").flatMap((list, i) => list.split("|").map((v) => ({ v, english: String(COUNTS[i]), count: COUNTS[i] }))),
    // The longest first: "I don't know" before "don't", "twelve" before "ten".
  ].sort((a, b) => b.v.length - a.v.length);
  const [before, after] = NO_SPACES.has(locale) ? ["", ""] : ["(?<![\\p{L}\\p{M}])", "(?![\\p{L}\\p{M}])"];
  const made = {
    find: new RegExp(`${before}(?:${variants.map((x) => escape(x.v)).join("|")})${after}|\\d[\\d.,]*%?|%`, "giu"),
    words: variants.map((x) => ({ test: new RegExp(`^${escape(x.v)}$`, "iu"), english: x.english, count: x.count })),
  };
  readers.set(locale, made);
  return made;
}

/** "15万5千" → "155000", "2 लाख" → "200000", "1 200" → "1200": digits the English rules can read. */
function plainDigits(text: string): string {
  return latinDigits(text)
    .replace(/(\d)[\s\u00a0\u202f'’](?=\d{3}(?!\d))/g, "$1")
    .replace(/(\d+(?:\.\d+)?)\s*[万만萬]\s*(?:(\d+)\s*[千천]|(\d{1,4})(?!\d))?/g, (_, a: string, b?: string, c?: string) => String(Math.round(Number(a) * 10_000 + Number(b ?? 0) * 1000 + Number(c ?? 0))))
    .replace(/(\d+)\s*[千천]/g, (_, a: string) => String(Number(a) * 1000))
    .replace(/(\d+(?:\.\d+)?)\s*(?:लाख)/g, (_, a: string) => String(Math.round(Number(a) * 100_000)));
}

/** What was said, in the English words the readers know. English, German and Spanish pass unchanged. */
export function inEnglish(text: string, locale: string): string {
  if (!WORDS[locale]) return text;
  const { find, words } = reader(locale);
  const plain = plainDigits(text.normalize("NFC"));
  const found = [...plain.matchAll(find)].map(([m]) => {
    if (/^[\d%]/.test(m)) return { english: m.replace(/[.,]+$/, ""), digits: m !== "%" } as { english: string; digits?: boolean; count?: number };
    const hit = words.find((w) => w.test.test(m));
    return { english: hit?.english ?? "", count: hit?.count };
  });

  // Digits win over number words. "One" is an article in many languages: a number only on its own.
  const counts = new Set(found.map((f) => f.count).filter((c): c is number => c !== undefined));
  if (counts.size > 1) counts.delete(1);
  const count = found.some((f) => f.digits) || counts.size !== 1 ? undefined : [...counts][0];
  let used = false;
  const out: string[] = [];
  for (const f of found) {
    if (f.count !== undefined) {
      if (f.count !== count || used) continue;
      used = true;
    }
    if (DENIED_FIRST.has(locale) && (f.english === "no" || f.english === ENGLISH.none) && DENIABLE.has(out[out.length - 1] ?? "")) out.splice(out.length - 1, 0, "no");
    else out.push(f.english);
  }
  return out.join(" ");
}

/** Only a word for moving on, said by itself. */
export const onlyNext = (text: string, locale: string): boolean => inEnglish(text, locale) === "next" && text.trim().length <= 24;

export const SPOKEN_LANGUAGES = Object.keys(WORDS);

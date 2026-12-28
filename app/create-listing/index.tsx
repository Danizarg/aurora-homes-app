import { useEffect, useRef, useState, type ComponentRef, type PropsWithChildren } from "react";
import {
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { Image } from "expo-image";
import Animated, { Easing, FadeInUp, ZoomIn, useAnimatedStyle, useSharedValue, withTiming } from "react-native-reanimated";
import { SafeAreaView, useSafeAreaInsets } from "react-native-safe-area-context";
import { router, useLocalSearchParams } from "expo-router";
import * as ImagePicker from "expo-image-picker";
import { Ionicons } from "@expo/vector-icons";
import { colors, motion, radius, shadow, spacing, typography } from "../../constants/theme";
import { Button } from "../../components/ui/Button";
import { TextField } from "../../components/ui/TextField";
import { Divider } from "../../components/ui/Divider";
import { PressableScale } from "../../components/ui/PressableScale";
import { Reveal, nativeOnly } from "../../components/ui/Reveal";
import { ZMark } from "../../components/brand/ZMark";
import { BlockersNotice, ConfirmationsPanel } from "../../components/listing/ConfirmationsPanel";
import { DetailsEditor } from "../../components/listing/DetailsEditor";
import { ListerChoice } from "../../components/listing/ListerChoice";
import { FloorPlanField, PlanOnWeb } from "../../components/listing/FloorPlanField";
import { PhotoGrid } from "../../components/listing/PhotoGrid";
import { ownWords } from "../../components/listing/fields";
import { VoiceControls } from "../../components/suza/VoiceControls";
import {
  type ListingDraftInput,
  type Positioning,
} from "../../lib/ai/service";
import { checkListing, generateListing } from "../../lib/ai/suzi";
import { lookupCoords } from "../../lib/geo/cities";
import { geocode } from "../../lib/geo/geocode";
import { invalidateRemoteListings } from "../../lib/search/service";
import type { AiGeneratedContent, Listing } from "../../types";
import { isSupabaseConfigured } from "../../lib/supabase/client";
import { createListingInSupabase, PhotoUploadError, saveFloorPlan, uploadListingImages } from "../../lib/supabase/listings";
import { photoLimitFor } from "../../lib/billing/plans";
import { usePlan } from "../../lib/billing/usePlan";
import { deleteStoredPhotos, shrinkPhoto } from "../../lib/supabase/photos";
import { classifyPhotos } from "../../lib/supabase/photoAi";
import { zouzaPhotoUrls } from "../../lib/supabase/photoRules";
import { useSession } from "../../lib/auth/session";
import { useDiscovery } from "../../lib/store/discovery";
import { useVoiceGuide } from "../../lib/voice/useVoiceGuide";
import { tts } from "../../lib/voice/tts";
import { latinDigits } from "../../lib/listings/amounts";
import { LISTING_TYPES, MAX_ROOMS, asksRentKind, listingTypeOf, parseCount, positioningForType, priceModeOf, spokenListingType, type ListingType } from "../../lib/listings/wizardAnswers";
import type { Confirmation } from "../../lib/listings/details";
import { emptyDetails, evaluate, patchFromAnswer, type DetailsValue, type GapContext } from "../../lib/listings/draft";
import { columnsFor, respond, seedAmenities, unseedAmenities } from "../../lib/listings/edit";
import { answerQuestion, newInterview, nextQuestion, type Interview } from "../../lib/listings/interview";
import { applyLabels, withCover, type EditablePhoto } from "../../lib/listings/photoSort";
import { formatMoney, propertyTypeLabel } from "../../lib/listings/presentation";
import {
  heardDraft, heardFeatures, heardNext, heardNumber, heardOnlyNext, heardPublish, heardQuestions, heardRentKind, heardYesNo, type HeardFeature,
} from "../../lib/listings/spokenDetails";
import { inEnglish, onlyNext } from "../../lib/listings/spokenWords";
import { BACK_ICON } from "../../lib/i18n/direction";
import { useLocale, useT } from "../../lib/i18n/native";
import { haptic } from "../../lib/ui/haptics";

type WizardStep = "photos" | "address" | "price" | "chat" | "details" | "generating" | "review" | "preview" | "success";

const listingTypeKey: Record<ListingType, string> = { rent: "listingType.rent", sale: "listingType.sale", rent_to_own: "listingType.rentToOwn" };

const propertyTypes = ["apartment", "villa", "townhouse", "studio", "loft", "house"] as const;

const generationStages = ["wiz.writing.1", "wiz.writing.2", "wiz.writing.3", "wiz.writing.4"];

interface ChatAnswers {
  propertyType?: string;
  bedrooms?: number;
  bathrooms?: number;
  sizeM2?: number;
  petsAllowed?: boolean;
  features?: string;
  positioning?: Positioning;
}

type Feature = HeardFeature;

const featureKey: Record<Feature, string> = {
  pool: "amenity.pool",
  seaView: "feature.seaView",
  terrace: "amenity.terrace",
  garden: "amenity.garden",
  furnished: "feature.furnished",
  garage: "amenity.parking",
};
const features = Object.keys(featureKey) as Feature[];

interface QuickReply {
  /** A message key, or a plain number. */
  label: string;
  value: string | number | boolean;
}

interface ChatQuestion {
  field: keyof ChatAnswers;
  /** The message key of what Zouza asks. */
  ask: string;
  quickReplies?: QuickReply[];
  keyboardType?: "number-pad" | "default";
  /** Several features may apply: the answer is the chosen keys, comma separated. */
  multi?: boolean;
  /** A room count: quick numbers plus a "+" that opens the number keypad. */
  count?: boolean;
}

const numbers = (upTo: number): QuickReply[] => Array.from({ length: upTo }, (_, i) => ({ label: String(i + 1), value: i + 1 }));

const questions: ChatQuestion[] = [
  { field: "propertyType", ask: "wiz.chat.propertyType", quickReplies: propertyTypes.map((type) => ({ label: `propertyType.${type}`, value: type })) },
  { field: "bedrooms", ask: "wiz.chat.bedrooms", count: true, quickReplies: numbers(5) },
  { field: "bathrooms", ask: "wiz.chat.bathrooms", count: true, quickReplies: numbers(3) },
  { field: "sizeM2", ask: "wiz.chat.size", keyboardType: "number-pad" },
  { field: "petsAllowed", ask: "wiz.chat.pets", quickReplies: [{ label: "common.yes", value: true }, { label: "common.no", value: false }] },
  { field: "features", ask: "wiz.chat.features", multi: true },
  {
    field: "positioning",
    // Rent or sale is chosen on the price step; this only asks which kind of rental.
    ask: "wiz.chat.rentKind",
    quickReplies: [
      { label: "wiz.chat.rentLong", value: "rent_long" },
      { label: "wiz.chat.rentHoliday", value: "rent_holiday" },
    ],
  },
];

interface ChatMessage {
  id: string;
  from: "ai" | "user";
  text: string;
}

const stepOrder: WizardStep[] = ["photos", "address", "price", "chat", "details", "generating", "review", "preview", "success"];

export default function AiListingBuilder() {
  const insets = useSafeAreaInsets();
  // Zouza (or the intent sheet) can arrive with the purpose already decided.
  const params = useLocalSearchParams<{ purpose?: string; duration?: string; from?: string }>();
  const presetPositioning: Positioning | undefined =
    params.purpose === "sell" ? "sale" : params.purpose === "rent_out" ? (params.duration === "short" ? "rent_holiday" : "rent_long") : undefined;
  const presetDuration = params.duration === "short" || params.duration === "seasonal" || params.duration === "long" ? params.duration : undefined;
  const [step, setStep] = useState<WizardStep>("photos");
  const t = useT();
  const { locale } = useLocale();
  const [photos, setPhotos] = useState<EditablePhoto[]>([]);
  // What the owner arranged by hand is never re-sorted.
  const arranged = useRef({ ordered: false, pickedCover: false });
  const asked = useRef(new Set<string>());
  const [sorting, setSorting] = useState(false);
  const [draggingPhoto, setDraggingPhoto] = useState(false);
  const [preparing, setPreparing] = useState(false);
  const [address, setAddress] = useState("");
  const [priceInput, setPriceInput] = useState("");

  const [picked, setPicked] = useState<Feature[]>([]);
  const [details, setDetails] = useState<DetailsValue>(() => emptyDetails());
  const [lister, setLister] = useState<"owner" | "agent">("owner");
  const [corrected, setCorrected] = useState<{ furnished?: boolean }>({});
  const [interview, setInterview] = useState<Interview>(newInterview);
  // Zouza's second look at the answers, once: its questions stay open until the owner answers them.
  const [aiQuestions, setAiQuestions] = useState<Confirmation[]>([]);
  const [checking, setChecking] = useState(false);
  const checked = useRef(false);
  const [plan, setPlan] = useState<string | null>(null);
  const [planSaved, setPlanSaved] = useState<boolean | null>(null);
  const [country, setCountry] = useState<string | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [questionIndex, setQuestionIndex] = useState(0);
  const [answers, setAnswers] = useState<ChatAnswers>(presetPositioning ? { positioning: presetPositioning } : {});
  const [geo, setGeo] = useState<{ lat: number; lng: number; approximate: boolean } | null>(null);
  const [textAnswer, setTextAnswer] = useState("");
  const [customCount, setCustomCount] = useState(false);
  const [countError, setCountError] = useState<string | null>(null);
  const introRef = useRef<string | null>(null);
  const priceMode = priceModeOf(answers.positioning);
  const listingType = listingTypeOf(answers.positioning, !!details.rent_to_own);

  function setListingType(type: ListingType) {
    setAnswers((prev) => ({ ...prev, positioning: positioningForType(type, prev.positioning) }));
    setDetails((prev) => ({ ...prev, rent_to_own: type === "rent_to_own" ? (prev.rent_to_own ?? emptyDetails(true).rent_to_own) : null }));
  }

  const [generated, setGenerated] = useState<AiGeneratedContent | null>(null);
  const textEdited = useRef(false);
  function editText(patch: Partial<AiGeneratedContent>) {
    textEdited.current = true;
    setGenerated((prev) => prev && { ...prev, ...patch });
  }
  const [stageIndex, setStageIndex] = useState(0);
  const [publishedId, setPublishedId] = useState<string | null>(null);
  const [publishing, setPublishing] = useState<"published" | "draft" | null>(null);
  const [savedAs, setSavedAs] = useState<"published" | "draft">("published");
  const [detailsDropped, setDetailsDropped] = useState(false);
  const [publishError, setPublishError] = useState<string | null>(null);
  const session = useSession();
  // The most photos this person's plan allows on one home (the database enforces it too).
  const maxPhotos = photoLimitFor(usePlan().plan);
  // Publishing needs an account (anonymous publishing is off). Without Supabase settings the app
  // stays a local demo and publishes to the phone.
  const needsAccount = isSupabaseConfigured && session.status !== "signedIn";

  const scrollRef = useRef<ComponentRef<typeof ScrollView>>(null);

  const { city, addressArea } = splitAddress(address);

  async function pickImages() {
    const room = maxPhotos - photos.length;
    if (room <= 0 || preparing) return;
    const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!permission.granted) return;
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ["images"],
      allowsMultipleSelection: true,
      selectionLimit: room,
      quality: 1,
    });
    if (result.canceled) return;
    // Shrunk right away: a camera original is 2-8 MB, a listing needs about 0.3 MB.
    setPreparing(true);
    try {
      const shrunk: string[] = [];
      for (const a of result.assets.slice(0, room)) shrunk.push(await shrinkPhoto(a.uri, a.width, a.height));
      setPhotos((prev) => withCover([...prev, ...shrunk.map((uri) => ({ id: uri, uri }))].slice(0, maxPhotos)));
    } finally {
      setPreparing(false);
    }
  }

  // Zouza names the rooms and orders the gallery. Only with an account (the server asks for one), so
  // someone who logs in later gets it then. Without an answer the photos stay as they were added.
  const signedIn = session.status === "signedIn";
  useEffect(() => {
    const todo = photos.filter((p) => p.category === undefined && !asked.current.has(p.id));
    if (!signedIn || todo.length === 0) return;
    todo.forEach((p) => asked.current.add(p.id));
    setSorting(true);
    void classifyPhotos(todo).then((labels) => {
      setSorting(false);
      if (labels.size > 0) setPhotos((now) => applyLabels(now, labels, arranged.current));
    });
  }, [photos, signedIn]);

  function startChat() {
    const intro = t("wiz.chat.intro");
    introRef.current = intro;
    setMessages([{ id: "intro", from: "ai", text: intro }]);
    if (guided && useDiscovery.getState().voice.speak) void tts.prefetch(`${intro} ${t(questions[0].ask)}`);
    setQuestionIndex(0);
    setStep("chat");
    setTimeout(() => askNext(0), 500);
  }

  function submitFeatures(keys: Feature[]) {
    const labels = features.filter((f) => keys.includes(f)).map((f) => t(featureKey[f]));
    setPicked([]);
    answerCurrentQuestion(labels.length ? labels.join(", ") : t("wiz.chat.none"), keys.join(","));
  }

  function askNext(index: number) {
    if (index < questions.length && questions[index].field === "positioning" && (listingType === "rent_to_own" || !asksRentKind(priceModeOf(answers.positioning), presetPositioning))) {
      askNext(index + 1);
      setQuestionIndex(index + 1);
      return;
    }
    if (index >= questions.length) {
      setMessages((prev) => [
        ...prev,
        { id: "done", from: "ai", text: t("wiz.chat.done") },
      ]);
      setTimeout(() => setStep("details"), 900);
      return;
    }
    presentQuestion(index);
  }

  // A question shows when Zouza starts saying it (at most 6 s late, so it never hangs), and the
  // next question's audio loads while this one is answered, so voice and text stay together.
  function presentQuestion(index: number) {
    const id = `q-${index}`;
    const text = t(questions[index].ask);
    let shown = false;
    const show = () => {
      if (shown) return;
      shown = true;
      setMessages((prev) => (prev.some((m) => m.id === id) ? prev : [...prev, { id, from: "ai", text }]));
    };
    if (!guided) return show();
    spokenIds.current.add(id);
    let spoken = text;
    if (introRef.current && !spokenIds.current.has("intro")) {
      spokenIds.current.add("intro");
      spoken = `${introRef.current} ${text}`;
    }
    guide.say(spoken, (h) => handlers.current.chat(index, h), show);
    setTimeout(show, 6000);
    const next = questions[index + 1];
    if (next && useDiscovery.getState().voice.speak) void tts.prefetch(t(next.ask));
  }

  function answerCurrentQuestion(label: string, value: string | number | boolean) {
    const question = questions[questionIndex];
    setAnswers((prev) => ({ ...prev, [question.field]: value }));
    if (question.field === "features") {
      // Ticking "pool" says there is one, not who may use it: the details step asks that.
      const has = String(value).split(",");
      const ticked = { pool: has.includes("pool"), terrace: has.includes("terrace"), garden: has.includes("garden"), parking: has.includes("garage") };
      setDetails((prev) => seedAmenities(unseedAmenities(prev, ticked), ticked));
    }
    setMessages((prev) => [...prev, { id: `a-${questionIndex}`, from: "user", text: label }]);
    setTextAnswer("");
    setCustomCount(false);
    setCountError(null);
    const next = questionIndex + 1;
    setQuestionIndex(next);
    setTimeout(() => askNext(next), 450);
  }

  function submitCount() {
    const n = parseCount(textAnswer);
    if (n === null) {
      setCountError(t("wiz.chat.countError", { max: MAX_ROOMS }));
      return;
    }
    answerCurrentQuestion(String(n), n);
  }

  function submitTextAnswer() {
    const n = Number(latinDigits(textAnswer).replace(/[^0-9]/g, ""));
    if (!n) {
      setCountError(t("wiz.chat.sizeError"));
      return;
    }
    answerCurrentQuestion(String(n), n);
  }

  /** The facts Zouza's questions are checked against. */
  function factsContext(): GapContext {
    const input = draftInput();
    return {
      mode: modeFor(input.positioning ?? "rent_long"),
      price_monthly: input.priceMonthly ?? null,
      bedrooms: input.bedrooms,
      bathrooms: input.bathrooms,
      size_m2: input.sizeM2,
      furnished: input.furnished,
      pets_allowed: input.petsAllowed,
      free_text: generated?.long_description,
      extra: aiQuestions,
    };
  }

  /** A confirmed answer that settles a number or a yes/no also corrects the fact itself. */
  function correctFacts(facts: Record<string, number | boolean> | null | undefined) {
    if (!facts) return;
    const { bedrooms, bathrooms, size_m2, pets_allowed, furnished } = facts;
    setAnswers((prev) => ({
      ...prev,
      ...(typeof bedrooms === "number" ? { bedrooms } : {}),
      ...(typeof bathrooms === "number" ? { bathrooms } : {}),
      ...(typeof size_m2 === "number" ? { sizeM2: size_m2 } : {}),
      ...(typeof pets_allowed === "boolean" ? { petsAllowed: pets_allowed } : {}),
    }));
    if (typeof furnished === "boolean") setCorrected({ furnished });
  }

  function answerConfirmation(c: Confirmation) {
    if (c.status === "confirmed" && c.answer) correctFacts(patchFromAnswer(c.key, c.answer));
    setDetails((prev) => respond(prev, c));
  }

  function draftInput(): ListingDraftInput {
    const positioning = answers.positioning ?? "rent_long";
    const intent: "rent_out" | "sell" = positioning === "sale" ? "sell" : "rent_out";
    const price = Number(priceInput) || 0;
    const ticked = (answers.features ?? "").split(",");
    const amenity = (kind: string) => details.amenities.find((a) => a.kind === kind);
    const rentOnly = (n: number | null) => (intent === "rent_out" && n ? n : undefined);
    return {
      intent,
      positioning,
      propertyType: answers.propertyType ?? "apartment",
      city: city || address.trim(),
      addressArea: addressArea || city || address.trim(),
      bedrooms: answers.bedrooms ?? 0,
      bathrooms: answers.bathrooms ?? 0,
      sizeM2: answers.sizeM2 ?? 0,
      pool: !!amenity("pool"),
      seaView: ticked.includes("seaView"),
      terrace: !!amenity("terrace"),
      garden: !!amenity("garden"),
      furnished: corrected.furnished ?? ticked.includes("furnished"),
      garage: !!amenity("parking"),
      parkingAccess: amenity("parking")?.access ?? undefined,
      petsAllowed: answers.petsAllowed ?? false,
      priceMonthly: intent === "rent_out" && price > 0 ? price : undefined,
      priceSale: intent === "sell" && price > 0 ? price : undefined,
      utilitiesMonthly: rentOnly(details.utilities_monthly),
      deposit: rentOnly(details.deposit),
      currency: details.currency,
      details: {
        amenities: details.amenities,
        other_details: details.other_details,
        max_occupants: details.max_occupants,
        currency: details.currency,
        advance_rent_months: details.advance_rent_months,
        advance_includes_first_month: details.advance_includes_first_month,
        upfront_charges: details.upfront_charges,
        rental_conditions: details.rental_conditions,
        rent_to_own: details.rent_to_own,
      },
      photoCount: photos.length,
    };
  }

  // stageIndex is reset to 0 by whoever moves the wizard into "generating",
  // so this effect only drives the stage ticker and the real generation.
  useEffect(() => {
    if (step !== "generating") return;
    const interval = setInterval(() => {
      setStageIndex((prev) => {
        if (prev >= generationStages.length - 1) {
          clearInterval(interval);
          return prev;
        }
        return prev + 1;
      });
    }, 550);
    let alive = true;
    generateListing(draftInput()).then((content) => {
      if (!alive) return;
      clearInterval(interval);
      // Written again after the details changed: the owner's own edits to the text stay.
      setGenerated((mine) =>
        mine && textEdited.current ? { ...content, title: mine.title, short_summary: mine.short_summary, long_description: mine.long_description } : content
      );
      setStageIndex(generationStages.length); // every stage ticked
      setTimeout(() => alive && setStep("review"), 350);
    });
    return () => {
      alive = false;
      clearInterval(interval);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [step]);

  function buildListing(id: string, ownerId: string, imageUris: string[], status: "published" | "draft"): Listing {
    const input = draftInput();
    const now = new Date().toISOString();
    return {
      id,
      owner_id: ownerId,
      mode: modeFor(input.positioning ?? "rent_long"),
      intent: input.intent,
      title: generated?.title ?? t("listing.headline", { type: propertyTypeLabel[input.propertyType as Listing["property_type"]], city: input.city }),
      description: generated?.long_description ?? "",
      city: input.city,
      country: country ?? "Spain",
      address_area: input.addressArea,
      property_type: input.propertyType as Listing["property_type"],
      bedrooms: input.bedrooms,
      bathrooms: input.bathrooms,
      size_m2: input.sizeM2,
      price_monthly: input.priceMonthly,
      price_sale: input.priceSale,
      pets_allowed: input.petsAllowed,
      sea_view: input.seaView,
      furnished: input.furnished,
      verified_owner: false,
      verified_property: false,
      lat: geo?.lat ?? lookupCoords(input.addressArea, input.city)?.lat,
      lng: geo?.lng ?? lookupCoords(input.addressArea, input.city)?.lng,
      location_approximate: geo ? geo.approximate : true,
      rental_duration: input.intent === "rent_out" ? presetDuration ?? (input.positioning === "rent_holiday" ? "short" : "long") : undefined,
      status,
      images: imageUris.map((uri, i) => ({
        id: `${id}-img-${i}`,
        listing_id: id,
        uri,
        position: i,
        category: photos[i]?.category,
        category_source: photos[i]?.category_source,
        is_cover: photos[i]?.cover,
      })),
      faq: generated?.faq ?? [],
      created_at: now,
      updated_at: now,
      lister_type: lister,
      // Amenities, pool and parking, deposit, charges, the move-in total, occupancy, rent-to-own,
      // questions and answers: all from the details step, and only what was stated there.
      ...undefinedForNull(columnsFor(details, factsContext(), generated?.language ?? locale)),
    };
  }

  async function save(status: "published" | "draft") {
    if (needsAccount) {
      // Log-in opens as a sheet over this wizard and closes back to this step, listing intact.
      router.push("/auth/login");
      return;
    }
    if (publishing) return;
    setPublishing(status);
    setPublishError(null);
    try {
      await saveNow(status);
    } finally {
      setPublishing(null);
    }
  }

  async function saveNow(status: "published" | "draft") {
    if (session.status !== "signedIn") {
      setPublishError(t("error.publishUnavailable"));
      return;
    }
    const ownerId = session.userId;
    let problem = t(status === "draft" ? "error.draftNotSaved" : "error.notPublished");
    try {
      const tempId = newId();
      const uploadedUrls = await uploadListingImages(ownerId, tempId, photos.map((p) => p.uri));
      const saved = await createListingInSupabase(buildListing(tempId, ownerId, uploadedUrls, status), ownerId);
      if ("id" in saved) {
        // The home is stored either way; the success screen says when its plan isn't.
        if (plan) setPlanSaved((await saveFloorPlan(saved.id, plan, null)) === "saved");
        invalidateRemoteListings();
        setPublishedId(saved.id);
        setSavedAs(saved.heldBack ? "draft" : status);
        setDetailsDropped(saved.detailsDropped);
        setStep("success");
        return;
      }
      if (saved.blocker) problem = t(`publish.blocked.${saved.blocker}`);
      else if (saved.problem) problem = saved.problem;
      // Not saved: take the photos back rather than leave them stored for nothing.
      void deleteStoredPhotos({ urls: zouzaPhotoUrls(uploadedUrls) });
    } catch (e) {
      if (e instanceof PhotoUploadError) problem = e.message;
    }
    // Never "published" when it isn't: the listing stays here to try again.
    setPublishError(problem);
  }

  /** Move on from the address step, resolving the typed (or spoken) area to real coordinates in the background. */
  function submitAddress(value: string) {
    setStep("price");
    geocode(value).then((t) => {
      // The geocoder's labels end with the country.
      setCountry(t?.source === "photon" ? (t.label.split(", ").pop() ?? null) : null);
      if (t) setGeo({ lat: t.point.lat, lng: t.point.lng, approximate: t.source === "local" });
      else {
        const parts = splitAddress(value);
        const c = lookupCoords(parts.addressArea, parts.city);
        setGeo(c ? { lat: c.lat, lng: c.lng, approximate: true } : null);
      }
    });
  }

  // ---------------------------------------------------------------- Zouza's voice guide
  // When Zouza brought them here (from the intro, or after they asked her to list a place), she
  // talks them through every step and listens for spoken answers. Taps and typing keep working.
  const [guided] = useState(() => params.from === "intro" || params.from === "suza" || useDiscovery.getState().guided);
  const guide = useVoiceGuide(guided);
  const spokenIds = useRef(new Set<string>());
  const handlers = useRef({
    photos: (_h: string) => {},
    address: (_h: string) => {},
    price: (_h: string) => {},
    chat: (_i: number, _h: string) => {},
    details: (_h: string) => {},
    review: (_h: string) => {},
    preview: (_h: string) => {},
  });
  const isSale = (answers.positioning ?? presetPositioning) === "sale";

  // Refresh the spoken-answer handlers after every render so they always act on current state.
  useEffect(() => {
    handlers.current.photos = (h) => {
      if (photos.length > 0 && heardNext(inEnglish(h, locale))) setStep("address");
      else guide.say(t("guide.photosFirst"), (x) => handlers.current.photos(x));
    };
    handlers.current.address = (h) => {
      const place = h
        .replace(/^(it'?s|it is|the place is|we'?re|we are|located|sie ist|es ist|sie liegt|est[áa])?\s*(in der|in|at|on|en)?\s+/i, "")
        .replace(/[.!?]+$/, "")
        .trim();
      if (place.length < 2) {
        guide.say(t("guide.addressAgain"), (x) => handlers.current.address(x));
        return;
      }
      setAddress(place);
      guide.say(t("guide.addressSet", { place }));
      submitAddress(place);
    };
    handlers.current.price = (h) => {
      const heard = spokenListingType(inEnglish(h, locale));
      // "1,200 a month" on a rent-to-own is still a rent-to-own.
      const type = heard === "rent" && listingType === "rent_to_own" ? listingType : heard;
      if (type) setListingType(type);
      const sale = type ? type === "sale" : isSale;
      const n = heardNumber(inEnglish(h, locale));
      if (n === null || n <= 0) {
        guide.say(t("guide.priceAgain"), (x) => handlers.current.price(x));
        return;
      }
      setPriceInput(String(Math.round(n)));
      guide.say(t(sale ? "guide.priceSetSale" : "guide.priceSetRent", { amount: formatMoney(Math.round(n), details.currency) }));
      startChat();
    };
    handlers.current.chat = (i, h) => {
      const q = questions[i];
      if (!q || i !== questionIndex) return;
      let answered: { label: string; value: string | number | boolean } | null = null;
      if (q.field === "positioning") {
        const kind = heardRentKind(inEnglish(h, locale));
        if (kind) answered = { label: t(kind === "rent_long" ? "wiz.chat.rentLong" : "wiz.chat.rentHoliday"), value: kind };
      } else if (q.multi) {
        const heard = heardFeatures(inEnglish(h, locale));
        if (heard) answered = { label: heard.map((f) => t(featureKey[f])).join(", ") || t("wiz.chat.none"), value: heard.join(",") };
      } else if (q.field === "petsAllowed") {
        const yes = heardYesNo(inEnglish(h, locale));
        if (yes !== null) answered = { label: t(yes ? "common.yes" : "common.no"), value: yes };
      } else if (q.count || q.keyboardType === "number-pad") {
        const n = heardNumber(inEnglish(h, locale));
        const fits = n !== null && n >= 0 && (q.count ? Number.isInteger(n) && n <= MAX_ROOMS : n > 0);
        if (fits) answered = { label: String(n), value: n };
      } else {
        const hit = q.quickReplies?.find((r) => [t(r.label), String(r.value)].some((name) => h.toLowerCase().includes(name.toLowerCase())));
        if (hit) answered = { label: t(hit.label), value: hit.value };
      }
      if (!answered) {
        guide.say(`${t("voice.sorry")} ${t(q.ask)}`, (x) => handlers.current.chat(i, x));
        return;
      }
      answerCurrentQuestion(answered.label, answered.value);
    };
    handlers.current.details = (h) => {
      const ctx = factsContext();
      const q = nextQuestion(interview, details, ctx, locale);
      if (q ? (heardOnlyNext(h) || onlyNext(h, locale)) : heardNext(inEnglish(h, locale))) {
        writeListing();
        return;
      }
      if (!q) {
        guide.say(t(blocked ? "voice.detailsOpen" : "voice.detailsDone"), (x) => handlers.current.details(x));
        return;
      }
      const heard = answerQuestion(interview, q, h, details, ctx, locale);
      if (!heard.understood) {
        guide.say(`${t("voice.sorry")} ${q.text ?? t(q.key, q.params)}`, (x) => handlers.current.details(x));
        return;
      }
      // The next question follows from the effect below, once the answer is on screen.
      reply.current = heard.reply ? t(heard.reply.key, heard.reply.params) : null;
      spokenQuestion.current = null;
      correctFacts(heard.facts);
      setInterview(heard.interview);
      setDetails(heard.details);
    };
    handlers.current.review = (h) => {
      if (heardNext(inEnglish(h, locale))) setStep("preview");
      else guide.say(t("guide.reviewWait"), (x) => handlers.current.review(x));
    };
    handlers.current.preview = (h) => {
      if (checking) {
        guide.say(t("confirm.checking"), (x) => handlers.current.preview(x));
      } else if (heardDraft(inEnglish(h, locale))) {
        void save("draft");
      } else if (blockers.length > 0) {
        if (heardQuestions(inEnglish(h, locale)) || heardYesNo(inEnglish(h, locale))) askAgain();
        else guide.say(t("voice.blocked"), (x) => handlers.current.preview(x));
      } else if (heardPublish(inEnglish(h, locale))) {
        guide.say(t(needsAccount ? "guide.logIn" : "guide.publishing"));
        void save("published");
      } else {
        guide.say(t("guide.notYet"));
      }
    };
  });

  const ctxNow = factsContext();
  const { amenities, confirmations, blockers } = evaluate(details, ctxNow);
  const blocked = blockers.length > 0;

  // One line per step, spoken when the step appears.
  useEffect(() => {
    if (!guided) return;
    const key = `step-${step}`;
    if (spokenIds.current.has(key)) return;
    spokenIds.current.add(key);
    switch (step) {
      case "photos":
        guide.say(
          t(isSale ? "guide.photosSale" : "guide.photosRent")
        );
        break;
      case "address":
        guide.say(t("guide.address"), (h) => handlers.current.address(h));
        break;
      case "price":
        guide.say(
          isSale
            ? t("guide.priceSale")
            : answers.positioning || presetPositioning
              ? t("guide.priceRent")
              : t("guide.priceOpen"),
          (h) => handlers.current.price(h)
        );
        break;
      case "generating":
        guide.say(t("guide.writing"));
        break;
      case "review":
        guide.say(
          t("guide.review", { title: generated?.title ?? "" }),
          (h) => handlers.current.review(h)
        );
        break;
      case "preview":
        guide.say(
          blocked ? t("voice.blocked") : t("guide.preview"),
          (h) => handlers.current.preview(h)
        );
        break;
      case "success":
        useDiscovery.getState().setGuided(false);
        guide.say(savedAs === "draft" ? t("draft.saved") : t("guide.live"));
        break;
      default:
        break;
    }
  }, [guided, step, guide, isSale, generated, answers.positioning, presetPositioning, blocked, savedAs, t]);

  // The details step, asked one question at a time while the form fills in. The question also moves on
  // when the owner answers it on screen instead; the pause lets them finish typing first.
  const reply = useRef<string | null>(null);
  const spokenQuestion = useRef<string | null>(null);
  const question = guided && step === "details" ? nextQuestion(interview, details, ctxNow, locale) : null;
  const questionId = guided && step === "details" ? (question?.id ?? "none") : null;
  const questionText = question ? (question.text ?? t(question.key, question.params)) : t(blocked ? "voice.detailsOpen" : "voice.detailsDone");
  useEffect(() => {
    if (questionId === null || spokenQuestion.current === questionId) return;
    const first = !spokenIds.current.has("details-intro");
    const timer = setTimeout(
      () => {
        spokenIds.current.add("details-intro");
        spokenQuestion.current = questionId;
        const line = [first ? t("voice.detailsIntro") : reply.current, questionText].filter(Boolean).join(" ");
        reply.current = null;
        guide.say(line, (h) => handlers.current.details(h));
      },
      first || reply.current !== null || spokenQuestion.current === null ? 0 : 1500
    );
    return () => clearTimeout(timer);
  }, [questionId, questionText, guide, t]);

  // Photos can only be picked by hand: once some are in, Zouza offers to move on.
  const hasPhotos = photos.length > 0;
  useEffect(() => {
    if (!guided || step !== "photos" || !hasPhotos || spokenIds.current.has("photos-added")) return;
    spokenIds.current.add("photos-added");
    guide.say(t("guide.photosAdded"), (h) => handlers.current.photos(h));
  }, [guided, step, hasPhotos, guide, t]);

  function goBack() {
    // "Generating" is a wait and the chat a conversation that is over: neither is a place to go
    // back to. The price step starts the chat again.
    if (step === "review") return setStep("details");
    if (step === "details") return setStep("price");
    const idx = stepOrder.indexOf(step);
    if (idx > 0) setStep(stepOrder[idx - 1]);
  }

  function writeListing() {
    if (!checked.current) {
      checked.current = true;
      setChecking(true);
      void checkListing(draftInput())
        .then(setAiQuestions)
        .finally(() => setChecking(false));
    }
    setStageIndex(0);
    setStep("generating");
  }

  /** Back to the details, with everything skipped earlier asked again. */
  function askAgain() {
    setInterview(newInterview());
    spokenQuestion.current = null;
    spokenIds.current.delete("step-preview");
    setStep("details");
  }

  const currentQuestion = questions[questionIndex];
  const progress = (stepOrder.indexOf(step) + 1) / stepOrder.length;
  // The bar eases to each new step instead of jumping, so progress reads as movement.
  const progressValue = useSharedValue(progress);
  useEffect(() => {
    progressValue.set(withTiming(progress, { duration: 320, easing: Easing.out(Easing.cubic) }));
  }, [progress, progressValue]);
  const progressStyle = useAnimatedStyle(() => ({ width: `${progressValue.get() * 100}%` }));
  const showFooter = step === "photos" || step === "address" || step === "price" || step === "details" || step === "review" || step === "preview";
  const canSaveDraft = step === "details" || step === "review" || step === "preview";

  const footer: Record<string, { label: string; disabled?: boolean; onPress: () => void }> = {
    photos: { label: t("common.next"), disabled: photos.length === 0, onPress: () => setStep("address") },
    address: {
      label: t("common.next"),
      disabled: !address.trim(),
      onPress: () => submitAddress(address),
    },
    price: { label: t("common.next"), disabled: !(Number(priceInput) > 0), onPress: startChat },
    details: { label: t("common.continue"), disabled: !(Number(priceInput) > 0), onPress: writeListing },
    review: { label: t("common.next"), onPress: () => setStep("preview") },
    preview: { label: t("listing.publish"), disabled: blocked || checking, onPress: () => void save("published") },
  };

  const formattedPrice = formatMoney(Number(priceInput || 0), details.currency);
  const cover = photos.find((p) => p.cover) ?? photos[0];

  return (
    <SafeAreaView style={styles.safe} edges={["top"]}>
      {/* Airbnb host-setup header: exit button right, thin progress bar underneath */}
      <View style={styles.header}>
        <PressableScale
          pressedScale={0.88}
          onPress={() => (step === "photos" ? router.back() : goBack())}
          hitSlop={10}
          accessibilityRole="button"
          accessibilityLabel={t("common.back")}
          style={styles.headerBack}
        >
          <Ionicons name={BACK_ICON} size={24} color={colors.text} />
        </PressableScale>
        <Text style={styles.headerTitle}>{t("wiz.title")}</Text>
        <Button label={t("common.exit")} variant="outline" size="sm" onPress={() => router.back()} />
      </View>
      <View style={styles.progressTrack}>
        <Animated.View style={[styles.progressFill, progressStyle]} />
      </View>

      {step === "photos" && (
        <StepFrame>
        <ScrollView contentContainerStyle={styles.content} scrollEnabled={!draggingPhoto}>
          <Text style={styles.stepTitle}>{t("wiz.photos.title")}</Text>
          <Text style={styles.stepBody}>{t("wiz.photos.body")}</Text>
          {preparing ? <Text style={styles.stepBody}>{t("wiz.photos.preparing")}</Text> : null}

          {photos.length === 0 ? (
            <PressableScale pressedScale={0.98} haptics accessibilityRole="button" style={styles.uploadDropzone} onPress={pickImages}>
              <Ionicons name="images-outline" size={40} color={colors.text} />
              <Text style={styles.uploadTitle}>{t("photos.add")}</Text>
              <Text style={styles.uploadBody}>{t("wiz.photos.library")}</Text>
            </PressableScale>
          ) : (
            <>
              <Text style={styles.photoNote} accessibilityLiveRegion="polite">
                {t("photos.limit", { count: photos.length, max: maxPhotos })}
                {sorting ? ` · ${t("photos.sorting")}` : ""}
              </Text>
              <Text style={styles.photoNote}>{photos.length >= maxPhotos ? t("photos.limitReached", { max: maxPhotos }) : t("photos.longPressHint")}</Text>
              <PhotoGrid
                photos={photos}
                onAdd={photos.length < maxPhotos ? () => void pickImages() : undefined}
                onDragging={setDraggingPhoto}
                onChange={(next, what) => {
                  if (what === "order") arranged.current.ordered = true;
                  if (what === "cover") arranged.current.pickedCover = true;
                  setPhotos(next);
                }}
              />
              {photos.some((p) => p.category) ? <Text style={styles.photoNote}>{t("photos.categoryNote")}</Text> : null}
            </>
          )}
          <View style={styles.plan}>
            <FloorPlanField uri={plan} onChange={setPlan} />
          </View>
        </ScrollView>
        </StepFrame>
      )}

      {step === "address" && (
        <StepFrame>
        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled" keyboardDismissMode="interactive" automaticallyAdjustKeyboardInsets>
          <Text style={styles.stepTitle}>{t("wiz.address.title")}</Text>
          <Text style={styles.stepBody}>{t("wiz.address.body")}</Text>
          <TextField
            label={t("wiz.address.label")}
            value={address}
            onChangeText={setAddress}
            placeholder={t("wiz.address.placeholder")}
            autoFocus
            returnKeyType="next"
            onSubmitEditing={() => {
              if (address.trim()) submitAddress(address);
            }}
          />
        </ScrollView>
        </StepFrame>
      )}

      {step === "price" && (
        <StepFrame>
        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled" keyboardDismissMode="interactive" automaticallyAdjustKeyboardInsets>
          <Text style={styles.stepTitle}>{t("wiz.price.title")}</Text>
          <Text style={styles.stepBody}>{t("wiz.price.body")}</Text>
          <View style={styles.modeSwitch} accessibilityRole="radiogroup">
            {LISTING_TYPES.map((m) => (
              <PressableScale
                key={m}
                pressedScale={0.97}
                accessibilityRole="radio"
                accessibilityState={{ selected: listingType === m }}
                style={[styles.modeOption, listingType === m && styles.modeOptionActive]}
                onPress={() => {
                  haptic.select();
                  setListingType(m);
                }}
              >
                <Text style={[styles.modeText, listingType === m && styles.modeTextActive]}>{t(listingTypeKey[m])}</Text>
              </PressableScale>
            ))}
          </View>
          <View style={styles.priceEntry}>
            <Text style={styles.priceCurrency}>{details.currency === "EUR" ? "€" : details.currency}</Text>
            <TextInput
              style={styles.priceInput}
              value={priceInput}
              onChangeText={setPriceInput}
              keyboardType="number-pad"
              placeholder="0"
              placeholderTextColor={colors.textTertiary}
              autoFocus
            />
            {priceMode === "rent" ? <Text style={styles.priceUnit} numberOfLines={1}>{t("wiz.price.perMonth")}</Text> : null}
          </View>
          <Text style={styles.priceHint}>
            {listingType === "rent_to_own" ? t("listingType.rentToOwn.hint") : t(priceMode === "rent" ? "wiz.price.rentHint" : "wiz.price.saleHint")}
          </Text>
        </ScrollView>
        </StepFrame>
      )}

      {step === "chat" && (
        <StepFrame>
        <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : undefined} keyboardVerticalOffset={90}>
          <ScrollView
            ref={scrollRef}
            contentContainerStyle={styles.chatContent}
            keyboardDismissMode="on-drag"
            onContentSizeChange={() => scrollRef.current?.scrollToEnd({ animated: true })}
          >
            {messages.map((m) => (
              <Animated.View key={m.id} entering={nativeOnly(FadeInUp.duration(220))} style={[styles.bubble, m.from === "ai" ? styles.bubbleAi : styles.bubbleUser]}>
                {m.from === "ai" ? (
                  <View style={styles.aiLabelRow}>
                    <ZMark size={10} color={colors.primaryDark} />
                    <Text style={styles.aiLabel}>Zouza</Text>
                  </View>
                ) : null}
                <Text style={m.from === "ai" ? styles.bubbleTextAi : styles.bubbleTextUser}>{m.text}</Text>
              </Animated.View>
            ))}
          </ScrollView>

          {currentQuestion && questionIndex < questions.length && (
            <View style={[styles.chatInputArea, { paddingBottom: Math.max(insets.bottom, spacing.md) }]}>
              {currentQuestion.count && customCount ? (
                <View>
                  <View style={styles.inputRow}>
                    <TextInput
                      style={styles.chatInput}
                      value={textAnswer}
                      onChangeText={(v) => {
                        setTextAnswer(latinDigits(v).replace(/[^0-9]/g, ""));
                        setCountError(null);
                      }}
                      placeholder={t(currentQuestion.field === "bathrooms" ? "wiz.chat.bathroomsField" : "wiz.chat.bedroomsField")}
                      placeholderTextColor={colors.textSecondary}
                      keyboardType="number-pad"
                      maxLength={2}
                      autoFocus
                      onSubmitEditing={submitCount}
                    />
                    <PressableScale
                      pressedScale={0.9}
                      accessibilityRole="button"
                      accessibilityLabel={t("wiz.chat.send")}
                      style={[styles.sendButton, !textAnswer.trim() && styles.sendIdle]}
                      onPress={submitCount}
                    >
                      <Ionicons name="arrow-up" size={18} color={colors.white} />
                    </PressableScale>
                  </View>
                  {countError ? <Text style={styles.countError}>{countError}</Text> : null}
                </View>
              ) : currentQuestion.multi ? (
                <View>
                  <View style={styles.chipRow}>
                    {features.map((option) => {
                      const on = picked.includes(option);
                      return (
                        <PressableScale
                          key={option}
                          pressedScale={0.95}
                          accessibilityRole="checkbox"
                          accessibilityLabel={t(featureKey[option])}
                          accessibilityState={{ checked: on }}
                          style={[styles.replyChip, on && styles.replyChipOn]}
                          onPress={() => {
                            haptic.select();
                            setPicked((all) => (on ? all.filter((k) => k !== option) : [...all, option]));
                          }}
                        >
                          <Text style={[styles.replyChipText, on && styles.replyChipTextOn]}>{t(featureKey[option])}</Text>
                        </PressableScale>
                      );
                    })}
                  </View>
                  <Button label={t(picked.length ? "common.done" : "wiz.chat.none")} variant="dark" onPress={() => submitFeatures(picked)} />
                </View>
              ) : currentQuestion.quickReplies ? (
                <View style={styles.chipRow}>
                  {currentQuestion.quickReplies.map((qr) => (
                    <PressableScale
                      key={qr.label}
                      pressedScale={0.95}
                      accessibilityRole="button"
                      style={styles.replyChip}
                      onPress={() => {
                        haptic.select();
                        answerCurrentQuestion(t(qr.label), qr.value);
                      }}
                    >
                      <Text style={styles.replyChipText}>{t(qr.label)}</Text>
                    </PressableScale>
                  ))}
                  {currentQuestion.count ? (
                    <PressableScale
                      pressedScale={0.95}
                      accessibilityRole="button"
                      accessibilityLabel={t("wiz.chat.otherNumber")}
                      style={styles.replyChip}
                      onPress={() => {
                        haptic.select();
                        setTextAnswer("");
                        setCustomCount(true);
                      }}
                    >
                      <Ionicons name="add" size={16} color={colors.text} />
                    </PressableScale>
                  ) : null}
                </View>
              ) : (
                <View style={styles.inputRow}>
                  <TextInput
                    style={styles.chatInput}
                    value={textAnswer}
                    onChangeText={setTextAnswer}
                    placeholder={t("wiz.chat.answerField")}
                    placeholderTextColor={colors.textSecondary}
                    keyboardType={currentQuestion.keyboardType ?? "default"}
                    onSubmitEditing={submitTextAnswer}
                  />
                  <PressableScale
                    pressedScale={0.9}
                    accessibilityRole="button"
                    accessibilityLabel={t("wiz.chat.send")}
                    style={[styles.sendButton, !textAnswer.trim() && styles.sendIdle]}
                    onPress={submitTextAnswer}
                  >
                    <Ionicons name="arrow-up" size={18} color={colors.white} />
                  </PressableScale>
                </View>
              )}
            </View>
          )}
        </KeyboardAvoidingView>
        </StepFrame>
      )}

      {step === "details" && (
        <StepFrame>
        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled" keyboardDismissMode="interactive" automaticallyAdjustKeyboardInsets>
          <Text style={styles.stepTitle}>{t("details.title")}</Text>
          <Text style={styles.stepBody}>{t("details.hint")}</Text>
          {questionId !== null && questionId !== "none" ? (
            <View style={[styles.bubble, styles.bubbleAi, styles.asking]} accessibilityLiveRegion="polite">
              <View style={styles.aiLabelRow}>
                <ZMark size={10} color={colors.primaryDark} />
                <Text style={styles.aiLabel}>Zouza</Text>
              </View>
              <Text style={styles.bubbleTextAi}>{questionText}</Text>
            </View>
          ) : null}
          <ConfirmationsPanel confirmations={confirmations} onRespond={answerConfirmation} />
          <DetailsEditor
            value={details}
            onChange={setDetails}
            mode={ctxNow.mode}
            rent={ctxNow.price_monthly}
            onRentChange={(n) => setPriceInput(n ? String(n) : "")}
            amenities={amenities}
          />
          <ListerChoice value={lister} onChange={setLister} />
        </ScrollView>
        </StepFrame>
      )}

      {step === "generating" && (
        <StepFrame>
        <View style={styles.centered}>
          <View style={styles.generatingIcon}>
            <ZMark size={32} color={colors.primaryDark} />
          </View>
          <Text style={styles.centeredTitle}>{t("wiz.writing.title")}</Text>
          <View style={{ alignSelf: "stretch", marginTop: spacing.lg }}>
            {generationStages.map((stage, i) => (
              <View key={stage} style={styles.stageRow}>
                <Ionicons
                  name={i < stageIndex ? "checkmark-circle" : i === stageIndex ? "ellipse" : "ellipse-outline"}
                  size={20}
                  color={i < stageIndex ? colors.success : i === stageIndex ? colors.text : colors.border}
                />
                <Text style={[styles.stageText, i <= stageIndex && styles.stageTextActive]}>{t(stage)}</Text>
              </View>
            ))}
          </View>
        </View>
        </StepFrame>
      )}

      {step === "review" && generated && (
        <StepFrame>
        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled" keyboardDismissMode="interactive" automaticallyAdjustKeyboardInsets>
          <Text style={styles.stepTitle}>{t("wiz.review.title")}</Text>
          <Text style={styles.stepBody}>{t("wiz.review.body")}</Text>

          <TextField label={t("edit.title")} style={ownWords} value={generated.title} onChangeText={(v) => editText({ title: v })} />
          <TextField label={t("edit.summary")} style={ownWords} value={generated.short_summary} onChangeText={(v) => editText({ short_summary: v })} multiline />
          <TextField label={t("edit.description")} style={ownWords} value={generated.long_description} onChangeText={(v) => editText({ long_description: v })} multiline />

          <Divider gap={spacing.md} />

          <Text style={styles.reviewSection}>{t("wiz.review.highlights")}</Text>
          {generated.feature_bullets.map((f) => (
            <View key={f} style={styles.bulletRow}>
              <Ionicons name="checkmark" size={18} color={colors.text} />
              <Text style={styles.bulletText}>{f}</Text>
            </View>
          ))}

          <Divider gap={spacing.md} />

          <Text style={styles.reviewSection}>{t(generated.lifestyle_paragraph ? "wiz.review.lifestyle" : "wiz.review.location")}</Text>
          {generated.lifestyle_paragraph ? <Text style={[styles.paragraph, { marginBottom: spacing.sm }]}>{generated.lifestyle_paragraph}</Text> : null}
          <Text style={styles.paragraph}>{generated.location_paragraph}</Text>

          <Divider gap={spacing.md} />

          {generated.ideal_profile ? (
            <>
              <Text style={styles.reviewSection}>{t("wiz.review.ideal")}</Text>
              <Text style={styles.paragraph}>{generated.ideal_profile}</Text>
              <Divider gap={spacing.md} />
            </>
          ) : null}

          <Text style={styles.reviewSection}>{t("wiz.review.price")}</Text>
          <Text style={styles.paragraph}>{generated.price_explanation}</Text>

          <Divider gap={spacing.md} />

          <Text style={styles.reviewSection}>{t("home.faq")}</Text>
          {generated.faq.map((item, i) => (
            <View key={item.question} style={[styles.faqRow, i === generated.faq.length - 1 && { borderBottomWidth: 0 }]}>
              <Text style={styles.faqQ}>{item.question}</Text>
              <Text style={styles.faqA}>{item.answer}</Text>
            </View>
          ))}

          <Divider gap={spacing.md} />

          <Text style={styles.reviewSection}>{t("wiz.review.knows")}</Text>
          {generated.agent_knowledge_base.map((k) => (
            <View key={k} style={styles.bulletRow}>
              <Ionicons name="chatbubble-ellipses-outline" size={16} color={colors.text} />
              <Text style={styles.bulletText}>{k}</Text>
            </View>
          ))}

        </ScrollView>
        </StepFrame>
      )}

      {step === "preview" && generated && (
        <StepFrame>
        <ScrollView contentContainerStyle={styles.content}>
          <Text style={styles.stepTitle}>{t("wiz.preview.title")}</Text>
          <Text style={styles.stepBody}>{t("wiz.preview.body")}</Text>
          {checking ? <Text style={styles.photoNote} accessibilityLiveRegion="polite">{t("confirm.checking")}</Text> : null}
          <BlockersNotice blockers={blockers} onFix={askAgain} />
          <View style={styles.previewCard}>
            {cover ? <Image source={{ uri: cover.uri }} style={styles.previewImage} contentFit="cover" transition={motion.image} /> : <View style={[styles.previewImage, { backgroundColor: colors.bgSecondary }]} />}
            <View style={styles.previewBody}>
              <View style={styles.previewTitleRow}>
                <Text style={styles.previewTitle} numberOfLines={1}>{generated.title}</Text>
                <View style={styles.previewRating}>
                  <Ionicons name="star" size={12} color={colors.text} />
                  <Text style={styles.previewRatingText}>{t("listing.new")}</Text>
                </View>
              </View>
              <Text style={styles.previewMeta}>{addressArea}, {city}</Text>
              <Text style={styles.previewMeta} numberOfLines={2}>{generated.short_summary}</Text>
              <Text style={styles.previewPrice}>
                <Text style={styles.previewPriceAmount}>{formattedPrice}</Text>
                {answers.positioning === "sale" ? null : <Text style={styles.previewPriceUnit}> {t("wiz.price.perMonth")}</Text>}
              </Text>
            </View>
          </View>
        </ScrollView>
        </StepFrame>
      )}

      {step === "success" && (
        <StepFrame>
        <View style={styles.centered}>
          <Animated.View entering={nativeOnly(ZoomIn.springify().damping(motion.springWater.damping).stiffness(motion.springWater.stiffness).mass(motion.springWater.mass))}>
            <Ionicons name="checkmark-circle" size={64} color={colors.success} />
          </Animated.View>
          <Text style={styles.centeredTitle}>{savedAs === "draft" ? t("draft.savedTitle") : t("wiz.live.title")}</Text>
          <Text style={styles.centeredBody}>
            {savedAs === "draft" ? t("draft.saved") : t("wiz.live.body")}
          </Text>
          {planSaved === false ? <Text style={styles.centeredBody} accessibilityRole="alert">{t("plan.saveFailed")}</Text> : null}
          {planSaved && publishedId ? <PlanOnWeb listingId={publishedId} /> : null}
          {detailsDropped ? <Text style={styles.centeredBody} accessibilityRole="alert">{t("details.notStored")}</Text> : null}
          {savedAs === "draft" ? <Button label={t("draft.openDashboard")} style={{ marginTop: spacing.xl, alignSelf: "stretch" }} onPress={() => router.replace("/owner-dashboard")} /> : null}
          <Button label={t("edit.view")} variant={savedAs === "draft" ? "outline" : "primary"} style={{ marginTop: savedAs === "draft" ? spacing.sm : spacing.xl, alignSelf: "stretch" }} onPress={() => publishedId && router.replace(`/listing/${publishedId}`)} />
          {savedAs === "published" ? <Button label={t("wiz.live.map")} variant="outline" style={{ marginTop: spacing.sm, alignSelf: "stretch" }} onPress={() => router.replace("/(tabs)")} /> : null}
          {geo?.approximate ? <Text style={styles.centeredBody}>{t("wiz.live.pin")}</Text> : null}
        </View>
        </StepFrame>
      )}

      {guide.canListen && (guide.voice.isOpen || showFooter || step === "chat") ? <VoiceControls voice={guide.voice} onOpen={guide.listenAgain} style={styles.voiceRow} /> : null}

      {canSaveDraft && needsAccount ? (
        <Text style={styles.gateNote}>{t("wiz.logInNote")}</Text>
      ) : null}
      {canSaveDraft && publishError ? <Text style={styles.gateNote}>{publishError}</Text> : null}
      {showFooter ? (
        <View style={[styles.footer, { paddingBottom: Math.max(insets.bottom, spacing.md) }]}>
          {canSaveDraft ? (
            <Button label={t("draft.save")} variant="link" loading={publishing === "draft"} disabled={publishing !== null} onPress={() => void save("draft")} />
          ) : (
            <Button label={t("common.back")} variant="link" onPress={() => (step === "photos" ? router.back() : goBack())} />
          )}
          <Button
            label={footer[step].label}
            variant={step === "preview" ? "primary" : "dark"}
            disabled={footer[step].disabled || publishing !== null}
            loading={step === "preview" && publishing === "published"}
            onPress={footer[step].onPress}
            style={{ minWidth: 120 }}
          />
        </View>
      ) : null}
    </SafeAreaView>
  );
}

/** Each step fades in as it takes the last one's place, so the builder reads as one flow rather than a run of hard cuts. */
function StepFrame({ children }: PropsWithChildren) {
  return (
    <Reveal variant="fade" duration={motion.swap} style={styles.stepFrame}>
      {children}
    </Reveal>
  );
}

/** The database's word for each kind of offer. Rent-to-own is a rental with terms. */
function modeFor(positioning: Positioning): Listing["mode"] {
  return positioning === "sale" ? "buy" : positioning === "rent_holiday" ? "stay" : "rent";
}

/** Database columns use null for "not stated", the app's listing leaves the field out. */
function undefinedForNull(columns: ReturnType<typeof columnsFor>): Partial<Listing> & Pick<Listing, "pool" | "garage"> {
  const { pool, garage, ...rest } = columns;
  return { ...Object.fromEntries(Object.entries(rest).map(([k, v]) => [k, v ?? undefined])), pool, garage };
}

/** Fresh ids for listings and uploads; kept outside the component so the render stays pure. */
function newId(prefix = "") {
  return `${prefix}${Date.now()}`;
}

function splitAddress(address: string): { city: string; addressArea: string } {
  const parts = address.split(",").map((p) => p.trim()).filter(Boolean);
  if (parts.length >= 2) return { addressArea: parts[0], city: parts[parts.length - 1] };
  return { city: parts[0] ?? "", addressArea: parts[0] ?? "" };
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.bg },
  header: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: spacing.md, paddingVertical: spacing.sm },
  headerBack: { width: 40, height: 40, alignItems: "center", justifyContent: "center" },
  headerTitle: { ...typography.smallBold, color: colors.text },
  progressTrack: { height: 4, backgroundColor: colors.bgTertiary },
  progressFill: { height: 4, backgroundColor: colors.text },
  stepFrame: { flex: 1 },
  content: { padding: spacing.lg, paddingBottom: spacing.xxl },
  stepTitle: { ...typography.display, color: colors.text, marginTop: spacing.sm },
  voiceRow: { paddingHorizontal: spacing.lg, paddingVertical: spacing.sm },
  photoNote: { ...typography.small, color: colors.textSecondary, marginBottom: spacing.md },
  plan: { marginTop: spacing.lg },
  asking: { marginBottom: spacing.lg },
  stepBody: { ...typography.body, color: colors.textSecondary, marginTop: spacing.md, marginBottom: spacing.xl },

  uploadDropzone: {
    borderWidth: 1, borderColor: colors.text, borderStyle: "dashed", borderRadius: radius.md,
    paddingVertical: spacing.xxl, alignItems: "center", backgroundColor: colors.bgSecondary,
  },
  uploadTitle: { ...typography.bodyBold, color: colors.text, marginTop: spacing.md },
  uploadBody: { ...typography.small, color: colors.textSecondary, marginTop: 2 },

  priceEntry: { flexDirection: "row", alignItems: "center", justifyContent: "center", marginTop: spacing.lg },
  priceCurrency: { fontSize: 44, fontWeight: "700", color: colors.text, marginEnd: 4 },
  priceInput: { fontSize: 56, fontWeight: "700", color: colors.text, minWidth: 80, flexShrink: 1, textAlign: "center", padding: 0 },
  modeSwitch: { flexDirection: "row", alignSelf: "center", backgroundColor: colors.bgSecondary, borderRadius: radius.pill, padding: 4, marginTop: spacing.lg },
  modeOption: { paddingVertical: spacing.sm, paddingHorizontal: spacing.md, borderRadius: radius.pill },
  modeOptionActive: { backgroundColor: colors.white, ...shadow.card },
  modeText: { ...typography.bodyBold, color: colors.textSecondary },
  modeTextActive: { color: colors.text },
  priceUnit: { ...typography.h3, color: colors.textSecondary, marginStart: spacing.xs, alignSelf: "flex-end", marginBottom: spacing.sm, flexShrink: 0 },
  countError: { ...typography.small, color: colors.error, marginTop: spacing.xs },
  priceHint: { ...typography.small, color: colors.textSecondary, textAlign: "center", marginTop: spacing.lg },

  chatContent: { padding: spacing.lg, paddingBottom: spacing.md, gap: spacing.sm },
  bubble: { paddingVertical: spacing.sm + 2, paddingHorizontal: spacing.md, borderRadius: radius.lg + 2, maxWidth: "85%" },
  bubbleAi: { backgroundColor: colors.bgSecondary, alignSelf: "flex-start", borderBottomStartRadius: radius.xs },
  bubbleUser: { backgroundColor: colors.text, alignSelf: "flex-end", borderBottomEndRadius: radius.xs },
  aiLabelRow: { flexDirection: "row", alignItems: "center", gap: 4, marginBottom: 2 },
  aiLabel: { ...typography.microBold, color: colors.primaryDark },
  bubbleTextAi: { ...typography.body, fontSize: 15, lineHeight: 21, color: colors.text },
  bubbleTextUser: { ...typography.body, fontSize: 15, lineHeight: 21, color: colors.white },
  chatInputArea: { paddingHorizontal: spacing.md, paddingTop: spacing.md, borderTopWidth: 1, borderTopColor: colors.divider, backgroundColor: colors.white },
  chipRow: { flexDirection: "row", flexWrap: "wrap" },
  replyChip: {
    borderWidth: 1, borderColor: colors.border, backgroundColor: colors.white, borderRadius: radius.pill,
    paddingVertical: spacing.sm + 2, paddingHorizontal: spacing.md, marginEnd: spacing.sm, marginBottom: spacing.sm,
  },
  replyChipOn: { backgroundColor: colors.text, borderColor: colors.text },
  replyChipTextOn: { color: colors.white },
  replyChipText: { ...typography.smallMedium, color: colors.text },
  inputRow: { flexDirection: "row", alignItems: "center", gap: spacing.sm },
  chatInput: {
    flex: 1, height: 44, borderWidth: 1, borderColor: colors.border, borderRadius: radius.pill,
    paddingHorizontal: spacing.md, color: colors.text, ...typography.body, fontSize: 15,
  },
  sendButton: { width: 40, height: 40, borderRadius: 20, backgroundColor: colors.primary, alignItems: "center", justifyContent: "center" },
  sendIdle: { backgroundColor: colors.textTertiary },

  centered: { flex: 1, alignItems: "center", justifyContent: "center", padding: spacing.xl },
  generatingIcon: { width: 72, height: 72, borderRadius: 36, backgroundColor: colors.primaryLight, alignItems: "center", justifyContent: "center" },
  centeredTitle: { ...typography.h1, color: colors.text, marginTop: spacing.lg, textAlign: "center" },
  centeredBody: { ...typography.body, color: colors.textSecondary, textAlign: "center", marginTop: spacing.sm },
  stageRow: { flexDirection: "row", alignItems: "center", gap: spacing.sm + 2, paddingVertical: spacing.sm },
  stageText: { ...typography.body, color: colors.textTertiary },
  stageTextActive: { color: colors.text },

  reviewSection: { ...typography.h3, color: colors.text, marginBottom: spacing.sm },
  bulletRow: { flexDirection: "row", alignItems: "flex-start", gap: spacing.sm, paddingVertical: spacing.xs },
  bulletText: { ...typography.body, color: colors.text, flex: 1 },
  paragraph: { ...typography.body, color: colors.text },
  faqRow: { paddingVertical: spacing.sm + 2, borderBottomWidth: 1, borderBottomColor: colors.divider },
  faqQ: { ...typography.bodyBold, color: colors.text },
  faqA: { ...typography.small, color: colors.textSecondary, marginTop: 2 },

  previewCard: { borderRadius: radius.md, overflow: "hidden" },
  previewImage: { width: "100%", aspectRatio: 1, borderRadius: radius.md },
  previewBody: { paddingTop: spacing.sm + 2 },
  previewTitleRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: spacing.sm },
  previewTitle: { ...typography.smallBold, fontSize: 15, color: colors.text, flex: 1 },
  previewRating: { flexDirection: "row", alignItems: "center", gap: 3 },
  previewRatingText: { ...typography.small, color: colors.text },
  previewMeta: { ...typography.small, color: colors.textSecondary, marginTop: 2 },
  previewPrice: { marginTop: spacing.sm },
  previewPriceAmount: { ...typography.smallBold, fontSize: 15, color: colors.text },
  previewPriceUnit: { ...typography.small, color: colors.text },

  gateNote: { ...typography.small, color: colors.textSecondary, textAlign: "center", paddingHorizontal: spacing.lg, paddingTop: spacing.sm },
  footer: {
    flexDirection: "row", alignItems: "center", justifyContent: "space-between",
    paddingHorizontal: spacing.lg, paddingTop: spacing.md, backgroundColor: colors.white, borderTopWidth: 1, borderTopColor: colors.divider,
  },
});

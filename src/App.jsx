import React, { useEffect, useMemo, useState } from "react";

const CURRENCIES = [
  { code: "INR", label: "₹ INR" },
  { code: "USD", label: "$ USD" },
  { code: "EUR", label: "€ EUR" },
  { code: "GBP", label: "£ GBP" },
  { code: "CAD", label: "$ CAD" },
  { code: "AUD", label: "$ AUD" },
  { code: "JPY", label: "¥ JPY" },
];

const UNITS = {
  kg: { family: "weight", factor: 1000, label: "kg", reference: 100, referenceLabel: "100 g" },
  g: { family: "weight", factor: 1, label: "g", reference: 100, referenceLabel: "100 g" },
  lb: { family: "weight", factor: 453.59237, label: "lb", reference: 100, referenceLabel: "100 g" },
  quintal: { family: "weight", factor: 100000, label: "quintal", reference: 100, referenceLabel: "100 g" },
  L: { family: "volume", factor: 1000, label: "L", reference: 100, referenceLabel: "100 ml" },
  ml: { family: "volume", factor: 1, label: "ml", reference: 100, referenceLabel: "100 ml" },
  km: { family: "length", factor: 1000, label: "km", reference: 1, referenceLabel: "1 m" },
  m: { family: "length", factor: 1, label: "m", reference: 1, referenceLabel: "1 m" },
  cm: { family: "length", factor: 0.01, label: "cm", reference: 1, referenceLabel: "1 m" },
  mm: { family: "length", factor: 0.001, label: "mm", reference: 1, referenceLabel: "1 m" },
  mile: { family: "length", factor: 1609.344, label: "mile", reference: 1, referenceLabel: "1 m" },
  ft: { family: "length", factor: 0.3048, label: "ft", reference: 1, referenceLabel: "1 m" },
  in: { family: "length", factor: 0.0254, label: "in", reference: 1, referenceLabel: "1 m" },
  nmi: { family: "length", factor: 1852, label: "nmi", reference: 1, referenceLabel: "1 m" },
  acre: { family: "area", factor: 4046.8564224, label: "acre", reference: 1, referenceLabel: "1 m²" },
  sqft: { family: "area", factor: 0.09290304, label: "sq ft", reference: 1, referenceLabel: "1 m²" },
  sqm: { family: "area", factor: 1, label: "m²", reference: 1, referenceLabel: "1 m²" },
  each: { family: "count", factor: 1, label: "each", reference: 1, referenceLabel: "1 item" },
};

const DEFAULT_UNIT_FORM = {
  price: "",
  baseAmount: "1",
  baseUnit: "kg",
  targetAmount: "100",
  targetUnit: "g",
};

const DEFAULT_PRODUCTS = [
  { name: "Product A", price: "", amount: "1", unit: "kg" },
  { name: "Product B", price: "", amount: "1", unit: "kg" },
];

function defaultTargetUnit(unit) {
  const family = UNITS[unit].family;
  if (family === "weight") return "g";
  if (family === "volume") return "ml";
  if (family === "length") return "m";
  if (family === "area") return "sqm";
  return "each";
}

function defaultTargetAmount(unit) {
  return unit === "g" || unit === "ml" ? "100" : "1";
}

function normalizeUnitForm(form) {
  const normalized = { ...DEFAULT_UNIT_FORM, ...form };
  if (!UNITS[normalized.targetUnit] || UNITS[normalized.targetUnit].family !== UNITS[normalized.baseUnit].family) {
    normalized.targetUnit = defaultTargetUnit(normalized.baseUnit);
    normalized.targetAmount = defaultTargetAmount(normalized.targetUnit);
  }
  return normalized;
}

function readStorage(key, fallback) {
  try {
    const stored = window.localStorage.getItem(key);
    return stored ? JSON.parse(stored) : fallback;
  } catch (error) {
    console.error(`Could not read ${key} from local storage.`, error);
    return fallback;
  }
}

function writeStorage(key, value) {
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch (error) {
    console.error(`Could not save ${key} to local storage.`, error);
    return false;
  }
}

function makeId() {
  return globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random()}`;
}

function formatCurrency(value, currency) {
  return new Intl.NumberFormat(undefined, {
    style: "currency",
    currency,
    maximumFractionDigits: 2,
  }).format(value);
}

function formatAmount(value) {
  return new Intl.NumberFormat(undefined, { maximumFractionDigits: 3 }).format(value);
}

function isNonNegative(value) {
  return value.trim() !== "" && Number.isFinite(Number(value)) && Number(value) >= 0;
}

function hasValue(value) {
  return value.trim() !== "";
}

function calculateUnitPrice(form, currency, unitMode, paidAmount, quantityUnit) {
  const amountValue = unitMode === "quantity" ? paidAmount : form.targetAmount;
  if (!hasValue(form.price) || !hasValue(form.baseAmount) || !hasValue(amountValue)) {
    return { status: "empty" };
  }
  if (!isNonNegative(form.price) || !isNonNegative(form.baseAmount) || !isNonNegative(amountValue)) {
    return { status: "error", message: "Prices and amounts must be valid numbers of zero or more." };
  }

  const baseUnit = UNITS[form.baseUnit];
  const targetUnit = UNITS[form.targetUnit];
  const baseAmount = Number(form.baseAmount);

  if (baseAmount === 0) {
    return { status: "error", message: "The amount covered by the price must be greater than zero." };
  }
  if (unitMode === "price" && baseUnit.family !== targetUnit.family) {
    return { status: "error", message: "Choose an amount unit in the same category as the pack size." };
  }

  const packPrice = Number(form.price);
  const pricePerBaseUnit = packPrice / (baseAmount * baseUnit.factor);
  const referencePrice = pricePerBaseUnit * baseUnit.reference;

  if (unitMode === "quantity") {
    if (packPrice === 0) {
      return { status: "error", message: "The pack price must be greater than zero to calculate a quantity." };
    }
    const displayUnit = UNITS[quantityUnit];
    if (displayUnit.family !== baseUnit.family) {
      return { status: "error", message: "Choose a display unit in the same category as the pack size." };
    }
    const packQuantity = Number(paidAmount) / (packPrice / baseAmount);
    const quantity = packQuantity * baseUnit.factor / displayUnit.factor;
    const summary = `${formatCurrency(Number(paidAmount), currency)} buys ${formatAmount(quantity)} ${displayUnit.label}`;
    return {
      status: "ready",
      mode: "quantity",
      quantity,
      quantityUnit,
      currency,
      amountLabel: `${formatAmount(quantity)} ${displayUnit.label}`,
      referenceLabel: baseUnit.referenceLabel,
      referencePrice,
      title: `${formatAmount(quantity)} ${displayUnit.label} for ${formatCurrency(Number(paidAmount), currency)}`,
      summary,
    };
  }

  const targetAmount = Number(form.targetAmount);
  const price = pricePerBaseUnit * targetAmount * targetUnit.factor;
  const summary = `${formatCurrency(price, currency)} for ${formatAmount(targetAmount)} ${targetUnit.label}`;

  return {
    status: "ready",
    mode: "price",
    price,
    currency,
    amountLabel: `${formatAmount(targetAmount)} ${targetUnit.label}`,
    referenceLabel: baseUnit.referenceLabel,
    referencePrice,
    title: `Price for ${formatAmount(targetAmount)} ${targetUnit.label}`,
    summary,
  };
}

function calculateProduct(product) {
  if (!isNonNegative(product.price) || !isNonNegative(product.amount)) return null;
  const unit = UNITS[product.unit];
  const amount = Number(product.amount);
  if (amount === 0) return { error: "Amount must be greater than zero." };
  return {
    family: unit.family,
    normalizedPrice: Number(product.price) / (amount * unit.factor),
    referencePrice: (Number(product.price) / (amount * unit.factor)) * unit.reference,
    referenceLabel: unit.referenceLabel,
  };
}

function calculateComparison(products, currency) {
  const [first, second] = products;
  if (!first.price.trim() || !second.price.trim()) return { status: "empty" };

  const firstRate = calculateProduct(first);
  const secondRate = calculateProduct(second);
  if (firstRate?.error || secondRate?.error) {
    return { status: "error", message: "Enter an amount greater than zero for each product." };
  }
  if (!firstRate || !secondRate) {
    return { status: "error", message: "Enter valid prices and amounts for both products." };
  }
  if (firstRate.family !== secondRate.family) {
    return { status: "error", message: "Compare products measured in the same category." };
  }

  const cheaperIndex = firstRate.normalizedPrice <= secondRate.normalizedPrice ? 0 : 1;
  const cheaper = products[cheaperIndex];
  const rates = [firstRate, secondRate];
  const difference = Math.abs(firstRate.referencePrice - secondRate.referencePrice);
  const isTie = firstRate.normalizedPrice === secondRate.normalizedPrice;

  return {
    status: "ready",
    currency,
    isTie,
    cheaperIndex,
    cheaperName: cheaper.name.trim() || `Product ${cheaperIndex + 1}`,
    cheaperRate: rates[cheaperIndex].referencePrice,
    difference,
    referenceLabel: firstRate.referenceLabel,
    rates: rates.map((rate) => rate.referencePrice),
    title: isTie ? "Same unit price" : `${cheaper.name.trim() || `Product ${cheaperIndex + 1}`} is better value`,
    summary: isTie
      ? `Both products cost ${formatCurrency(rates[cheaperIndex].referencePrice, currency)} per ${firstRate.referenceLabel}`
      : `${formatCurrency(rates[cheaperIndex].referencePrice, currency)} per ${firstRate.referenceLabel} — better value`,
  };
}

function calculateSavings(form, currency) {
  if (!hasValue(form.original) || !hasValue(form.given)) return { status: "empty" };
  if (!isNonNegative(form.original) || !isNonNegative(form.given)) {
    return { status: "error", message: "Prices must be valid numbers of zero or more." };
  }
  const original = Number(form.original);
  const given = Number(form.given);
  const difference = original - given;
  const percent = original === 0 ? null : (Math.abs(difference) / original) * 100;
  return {
    status: "ready",
    currency,
    original,
    given,
    difference,
    percent,
    title: difference > 0 ? "Savings" : difference < 0 ? "Price difference" : "Same price",
    summary: difference > 0
      ? `Save ${formatCurrency(difference, currency)} (${formatAmount(percent)}% off)`
      : difference < 0
        ? `${formatCurrency(Math.abs(difference), currency)} more than the original${percent === null ? "" : ` (${formatAmount(percent)}%)`}`
        : "The prices are the same",
  };
}

function Icon({ name, size = 17 }) {
  const shared = {
    width: size,
    height: size,
    viewBox: "0 0 24 24",
    fill: "none",
    stroke: "currentColor",
    strokeWidth: 1.8,
    strokeLinecap: "round",
    strokeLinejoin: "round",
    "aria-hidden": true,
  };

  const paths = {
    share: <><circle cx="18" cy="5" r="3" /><circle cx="6" cy="12" r="3" /><circle cx="18" cy="19" r="3" /><path d="m8.7 10.7 6.6-4.4M8.7 13.3l6.6 4.4" /></>,
    heart: <path d="M20.8 8.8c0 5.2-8.8 10-8.8 10s-8.8-4.8-8.8-10a4.6 4.6 0 0 1 8.8-1.9 4.6 4.6 0 0 1 8.8 1.9Z" />,
    clock: <><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></>,
    moon: <path d="M20.5 14.4A8.5 8.5 0 0 1 9.6 3.5 8.5 8.5 0 1 0 20.5 14.4Z" />,
    sun: <><circle cx="12" cy="12" r="4" /><path d="M12 2v2m0 16v2M4.93 4.93l1.42 1.42m11.3 11.3 1.42 1.42M2 12h2m16 0h2M4.93 19.07l1.42-1.42m11.3-11.3 1.42-1.42" /></>,
    check: <path d="m5 12 4 4L19 6" />,
    close: <><path d="m18 6-12 12M6 6l12 12" /></>,
    compare: <><path d="M8 3H5a2 2 0 0 0-2 2v3m13-5h3a2 2 0 0 1 2 2v3M3 16v3a2 2 0 0 0 2 2h3m8 0h3a2 2 0 0 0 2-2v-3" /><path d="M7 12h10m-3-3 3 3-3 3" /></>,
  };

  return <svg {...shared}>{paths[name]}</svg>;
}

function Logo() {
  return (
    <a className="brand" href="#" aria-label="QuickPrice home">
      <svg className="brand-mark" viewBox="0 0 36 36" role="img" aria-label="QuickPrice logo">
        <path d="M18 3.75 31.25 11.4v13.2L18 32.25 4.75 24.6V11.4L18 3.75Z" fill="currentColor" />
        <path d="M22.8 14.2a6.3 6.3 0 1 0 .1 7.7l4 4" fill="none" stroke="white" strokeWidth="2.3" strokeLinecap="round" />
        <path d="M18 11.1a6.3 6.3 0 0 1 4.8 10.4" fill="none" stroke="white" strokeWidth="2.3" strokeLinecap="round" />
      </svg>
      <span>QuickPrice</span>
    </a>
  );
}

function UnitOptions({ value, onChange, label, family }) {
  const groups = [
    { label: "Weight", units: ["kg", "g", "lb", "quintal"] },
    { label: "Volume", units: ["L", "ml"] },
    { label: "Length", units: ["km", "m", "cm", "mm", "mile", "ft", "in", "nmi"] },
    { label: "Area", units: ["acre", "sqft", "sqm"] },
    { label: "Count", units: ["each"] },
  ];

  return (
    <select aria-label={label} value={value} onChange={onChange}>
      {groups.map((group) => {
        const units = group.units.filter((unit) => !family || UNITS[unit].family === family);
        return units.length > 0 && (
          <optgroup key={group.label} label={group.label}>
            {units.map((unit) => <option key={unit} value={unit}>{UNITS[unit].label}</option>)}
          </optgroup>
        );
      })}
    </select>
  );
}

function App() {
  const [currency, setCurrency] = useState(() => readStorage("quickprice-currency", "INR"));
  const [darkMode, setDarkMode] = useState(() => readStorage("quickprice-dark-mode", false));
  const [tab, setTab] = useState("unit");
  const [unitForm, setUnitForm] = useState(DEFAULT_UNIT_FORM);
  const [unitMode, setUnitMode] = useState("price");
  const [paidAmount, setPaidAmount] = useState("");
  const [quantityUnit, setQuantityUnit] = useState(DEFAULT_UNIT_FORM.baseUnit);
  const [products, setProducts] = useState(DEFAULT_PRODUCTS);
  const [savingsForm, setSavingsForm] = useState({ original: "", given: "" });
  const [recents, setRecents] = useState(() => readStorage("quickprice-recents", []));
  const [favorites, setFavorites] = useState(() => readStorage("quickprice-favorites", []));
  const [notice, setNotice] = useState("");

  const unitResult = useMemo(
    () => calculateUnitPrice(unitForm, currency, unitMode, paidAmount, quantityUnit),
    [unitForm, currency, unitMode, paidAmount, quantityUnit],
  );
  const comparison = useMemo(() => calculateComparison(products, currency), [products, currency]);
  const savings = useMemo(() => calculateSavings(savingsForm, currency), [savingsForm, currency]);

  useEffect(() => {
    if (writeStorage("quickprice-currency", currency)) return;
    setNotice("Could not save your currency preference on this device.");
  }, [currency]);

  useEffect(() => {
    if (writeStorage("quickprice-dark-mode", darkMode)) return;
    setNotice("Could not save your display preference on this device.");
  }, [darkMode]);

  useEffect(() => {
    if (!writeStorage("quickprice-recents", recents)) {
      setNotice("Could not save recent calculations on this device.");
    }
  }, [recents]);

  useEffect(() => {
    if (!writeStorage("quickprice-favorites", favorites)) {
      setNotice("Could not save favorites on this device.");
    }
  }, [favorites]);

  useEffect(() => {
    if (!notice) return undefined;
    const timeout = window.setTimeout(() => setNotice(""), 3200);
    return () => window.clearTimeout(timeout);
  }, [notice]);

  const activeCalculation = useMemo(() => {
    if (tab === "unit" && unitResult.status === "ready") {
      return {
        mode: "unit",
        title: unitResult.title,
        summary: unitResult.summary,
        payload: { form: unitForm, unitMode, paidAmount, quantityUnit },
        fingerprint: JSON.stringify(["unit", unitForm, unitMode, paidAmount, quantityUnit, currency]),
      };
    }
    if (tab === "compare" && comparison.status === "ready") {
      return {
        mode: "compare",
        title: comparison.title,
        summary: comparison.summary,
        payload: products,
        fingerprint: JSON.stringify(["compare", products, currency]),
      };
    }
    if (tab === "savings" && savings.status === "ready") {
      return {
        mode: "savings",
        title: savings.title,
        summary: savings.summary,
        payload: savingsForm,
        fingerprint: JSON.stringify(["savings", savingsForm, currency]),
      };
    }
    return null;
  }, [tab, unitResult, unitForm, unitMode, paidAmount, quantityUnit, comparison, products, savings, savingsForm, currency]);

  useEffect(() => {
    if (!activeCalculation) return undefined;
    const timeout = window.setTimeout(() => {
      setRecents((previous) => {
        if (previous[0]?.fingerprint === activeCalculation.fingerprint) return previous;
        const entry = {
          ...activeCalculation,
          id: makeId(),
          currency,
          createdAt: new Date().toISOString(),
        };
        return [entry, ...previous.filter((item) => item.fingerprint !== entry.fingerprint)].slice(0, 8);
      });
    }, 650);
    return () => window.clearTimeout(timeout);
  }, [activeCalculation, currency]);

  async function shareResult(text) {
    try {
      if (navigator.share) {
        await navigator.share({ title: "QuickPrice result", text });
        return;
      }
      if (navigator.clipboard) {
        await navigator.clipboard.writeText(text);
        setNotice("Calculation copied to clipboard.");
        return;
      }
      setNotice("Sharing is not available in this browser.");
    } catch (error) {
      if (error.name === "AbortError") return;
      console.error("Could not share the calculation.", error);
      setNotice("Could not share this calculation. Please try again.");
    }
  }

  function restoreRecent(item) {
    setTab(item.mode);
    setCurrency(item.currency || currency);
    if (item.mode === "unit") {
      if (item.payload.form) {
        const form = normalizeUnitForm(item.payload.form);
        setUnitForm(form);
        setUnitMode(item.payload.unitMode || "price");
        setPaidAmount(item.payload.paidAmount || "");
        const savedUnit = item.payload.quantityUnit;
        const packUnit = form.baseUnit;
        setQuantityUnit(savedUnit && UNITS[savedUnit]?.family === UNITS[packUnit]?.family ? savedUnit : packUnit);
      } else {
        const form = normalizeUnitForm(item.payload);
        setUnitForm(form);
        setUnitMode("price");
        setPaidAmount("");
        setQuantityUnit(form.baseUnit);
      }
    }
    if (item.mode === "compare") setProducts(item.payload);
    if (item.mode === "savings") setSavingsForm(item.payload);
  }

  function saveFavorite() {
    if (comparison.status !== "ready") return;
    const favorite = {
      id: makeId(),
      currency,
      products: products.map((product) => ({ ...product })),
      summary: comparison.summary,
      title: products.map((product, index) => product.name.trim() || `Product ${index + 1}`).join(" vs "),
    };
    setFavorites((previous) => [favorite, ...previous].slice(0, 12));
    setNotice("Comparison saved to favorites.");
  }

  function loadFavorite(favorite) {
    setProducts(favorite.products);
    setCurrency(favorite.currency);
    setTab("compare");
  }

  function removeFavorite(id) {
    setFavorites((previous) => previous.filter((item) => item.id !== id));
  }

  function updateProduct(index, key, value) {
    setProducts((current) => current.map((product, productIndex) => (
      productIndex === index ? { ...product, [key]: value } : product
    )));
  }

  function updatePackUnit(nextUnit) {
    const selectedUnit = UNITS[nextUnit];
    setUnitForm((current) => {
      if (UNITS[current.targetUnit].family === selectedUnit.family) {
        return { ...current, baseUnit: nextUnit };
      }
      const targetUnit = defaultTargetUnit(nextUnit);
      return {
        ...current,
        baseUnit: nextUnit,
        targetUnit,
        targetAmount: defaultTargetAmount(targetUnit),
      };
    });
    setQuantityUnit(nextUnit);
  }

  const resultForShare = tab === "unit"
    ? unitResult.status === "ready" ? unitResult.summary : ""
    : tab === "compare"
      ? comparison.status === "ready" ? comparison.summary : ""
      : savings.status === "ready" ? savings.summary : "";

  return (
    <div className={`app ${darkMode ? "dark" : ""}`}>
      <div className="app-frame">
        <header className="site-header">
          <Logo />
          <div className="header-controls">
            <label className="currency-control">
              <span className="sr-only">Currency</span>
              <select value={currency} onChange={(event) => setCurrency(event.target.value)} aria-label="Currency">
                {CURRENCIES.map((item) => <option key={item.code} value={item.code}>{item.label}</option>)}
              </select>
            </label>
            <button
              className="icon-button theme-toggle"
              type="button"
              onClick={() => setDarkMode((value) => !value)}
              aria-label={darkMode ? "Switch to light mode" : "Switch to dark mode"}
              title={darkMode ? "Light mode" : "Dark mode"}
            >
              <Icon name={darkMode ? "sun" : "moon"} size={16} />
            </button>
          </div>
        </header>

        <section className="hero">
          <p className="eyebrow">SMARTER SHOPPING STARTS HERE</p>
          <h1>Compare before you buy.</h1>
          <p>Compare weight, volume, length, and area across compatible units. No guesswork.</p>
        </section>

        <div className="workspace">
          <main className="main-column">
            <section className="calculator-card" aria-label="Price calculator">
              <div className="calculator-heading">
                <div>
                  <p className="section-kicker">SHOPPING TOOLS</p>
                  <h2>Price calculator</h2>
                </div>
                <div className="tab-list" role="tablist" aria-label="Calculator type">
                  {[
                    ["unit", "Unit price"],
                    ["compare", "Compare"],
                    ["savings", "Savings"],
                  ].map(([value, label]) => (
                    <button
                      className={`tab-button ${tab === value ? "active" : ""}`}
                      key={value}
                      type="button"
                      role="tab"
                      aria-selected={tab === value}
                      onClick={() => setTab(value)}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>

              {tab === "unit" && (
                <div className="tool-content" role="tabpanel">
                  <p className="tool-description">
                    {unitMode === "price"
                      ? "Enter an amount to find its price."
                      : "Enter what you paid to find how much you received."}
                  </p>
                  <div className="direction-switch" role="group" aria-label="Unit price calculation">
                    <button
                      className={`direction-button ${unitMode === "price" ? "active" : ""}`}
                      type="button"
                      aria-pressed={unitMode === "price"}
                      onClick={() => setUnitMode("price")}
                    >
                      Find price
                    </button>
                    <button
                      className={`direction-button ${unitMode === "quantity" ? "active" : ""}`}
                      type="button"
                      aria-pressed={unitMode === "quantity"}
                      onClick={() => setUnitMode("quantity")}
                    >
                      Find quantity
                    </button>
                  </div>
                  <div className="fields-grid">
                    <label className="field">
                      <span>Price on the pack</span>
                      <div className="input-shell">
                        <span className="currency-symbol">{new Intl.NumberFormat(undefined, { style: "currency", currency, maximumFractionDigits: 0 }).formatToParts(0).find((part) => part.type === "currency")?.value}</span>
                        <input aria-label="Price on the pack" type="number" min="0" step="any" inputMode="decimal" placeholder="0.00" value={unitForm.price} onChange={(event) => setUnitForm({ ...unitForm, price: event.target.value })} />
                      </div>
                    </label>
                    <label className="field">
                      <span>Pack size</span>
                      <div className="input-shell">
                        <input aria-label="Pack size" type="number" min="0" step="any" inputMode="decimal" value={unitForm.baseAmount} onChange={(event) => setUnitForm({ ...unitForm, baseAmount: event.target.value })} />
                        <UnitOptions label="Pack unit" value={unitForm.baseUnit} onChange={(event) => updatePackUnit(event.target.value)} />
                      </div>
                    </label>
                  </div>
                  {unitMode === "price" ? (
                    <label className="field target-field">
                      <span>Amount you need</span>
                      <div className="input-shell">
                        <input aria-label="Amount you need" type="number" min="0" step="any" inputMode="decimal" value={unitForm.targetAmount} onChange={(event) => setUnitForm({ ...unitForm, targetAmount: event.target.value })} />
                        <UnitOptions
                          label="Amount unit"
                          value={unitForm.targetUnit}
                          family={UNITS[unitForm.baseUnit].family}
                          onChange={(event) => setUnitForm({ ...unitForm, targetUnit: event.target.value })}
                        />
                      </div>
                    </label>
                  ) : (
                    <div className="fields-grid quantity-fields">
                      <label className="field">
                        <span>Amount paid</span>
                        <div className="input-shell">
                          <span className="currency-symbol">{new Intl.NumberFormat(undefined, { style: "currency", currency, maximumFractionDigits: 0 }).formatToParts(0).find((part) => part.type === "currency")?.value}</span>
                          <input aria-label="Amount paid" type="number" min="0" step="any" inputMode="decimal" placeholder="0.00" value={paidAmount} onChange={(event) => setPaidAmount(event.target.value)} />
                        </div>
                      </label>
                      <label className="field">
                        <span>Show quantity in</span>
                        <div className="input-shell display-unit-shell">
                          <select
                            aria-label="Quantity display unit"
                            value={quantityUnit}
                            onChange={(event) => setQuantityUnit(event.target.value)}
                          >
                            {Object.entries(UNITS)
                              .filter(([, unit]) => unit.family === UNITS[unitForm.baseUnit].family)
                              .map(([unit, info]) => <option key={unit} value={unit}>{info.label}</option>)}
                          </select>
                        </div>
                      </label>
                    </div>
                  )}

                  <ResultCard
                    label={unitResult.status === "error" ? "CHECK YOUR DETAILS" : unitMode === "quantity" ? "ESTIMATED QUANTITY" : "ESTIMATED PRICE"}
                    value={unitResult.status === "ready"
                      ? unitMode === "quantity" ? formatAmount(unitResult.quantity) : formatCurrency(unitResult.price, currency)
                      : "—"}
                    detail={unitResult.status === "ready"
                      ? unitMode === "quantity" ? `${UNITS[unitResult.quantityUnit].label} for ${formatCurrency(Number(paidAmount), currency)}` : `for ${unitResult.amountLabel}`
                      : ""}
                    note={unitResult.status === "ready"
                      ? unitMode === "quantity"
                        ? `${formatCurrency(Number(unitForm.price) / Number(unitForm.baseAmount), currency)} per ${UNITS[unitForm.baseUnit].label} · ${formatCurrency(unitResult.referencePrice, currency)} per ${unitResult.referenceLabel}`
                        : `${formatCurrency(unitResult.referencePrice, currency)} per ${unitResult.referenceLabel}`
                      : unitResult.message || (unitMode === "quantity"
                        ? "Enter the pack price, pack size, and amount paid to calculate the quantity."
                        : "Enter the pack price to calculate your cost.")}
                    error={unitResult.status === "error"}
                    actions={unitResult.status === "ready" && (
                      <button className="text-button" type="button" onClick={() => shareResult(unitResult.summary)}>
                        <Icon name="share" size={15} /> Share result
                      </button>
                    )}
                  />
                </div>
              )}

              {tab === "compare" && (
                <div className="tool-content" role="tabpanel">
                  <p className="tool-description">Compare the unit price of two products to spot the better value.</p>
                  <div className="product-grid">
                    {products.map((product, index) => (
                      <section className="product-entry" key={index} aria-label={`Product ${index + 1}`}>
                        <div className="product-title">
                          <span className="product-index">{index + 1}</span>
                          <label className="field product-name">
                            <span className="sr-only">Product {index + 1} name</span>
                            <input aria-label={`Product ${index + 1} name`} type="text" maxLength="36" value={product.name} onChange={(event) => updateProduct(index, "name", event.target.value)} />
                          </label>
                        </div>
                        <label className="field">
                          <span>Price</span>
                          <div className="input-shell">
                            <span className="currency-symbol">{new Intl.NumberFormat(undefined, { style: "currency", currency, maximumFractionDigits: 0 }).formatToParts(0).find((part) => part.type === "currency")?.value}</span>
                            <input aria-label={`Product ${index + 1} price`} type="number" min="0" step="any" inputMode="decimal" placeholder="0.00" value={product.price} onChange={(event) => updateProduct(index, "price", event.target.value)} />
                          </div>
                        </label>
                        <label className="field">
                          <span>Amount</span>
                          <div className="input-shell">
                            <input aria-label={`Product ${index + 1} amount`} type="number" min="0" step="any" inputMode="decimal" value={product.amount} onChange={(event) => updateProduct(index, "amount", event.target.value)} />
                            <UnitOptions label={`Product ${index + 1} unit`} value={product.unit} onChange={(event) => updateProduct(index, "unit", event.target.value)} />
                          </div>
                        </label>
                        <p className="product-rate">
                          {calculateProduct(product)?.referencePrice !== undefined && !calculateProduct(product)?.error
                            ? `${formatCurrency(calculateProduct(product).referencePrice, currency)} / ${calculateProduct(product).referenceLabel}`
                            : "Unit price will appear here"}
                        </p>
                      </section>
                    ))}
                  </div>
                  <ResultCard
                    label={comparison.status === "ready" ? comparison.isTie ? "SAME UNIT PRICE" : "BETTER VALUE" : comparison.status === "error" ? "CAN’T COMPARE" : "PRODUCT COMPARISON"}
                    value={comparison.status === "ready" ? comparison.isTie ? "Same unit price" : comparison.cheaperName : "—"}
                    detail={comparison.status === "ready" ? `${formatCurrency(comparison.cheaperRate, currency)} / ${comparison.referenceLabel}` : ""}
                    note={comparison.status === "ready"
                      ? comparison.isTie
                        ? `Both products cost the same per ${comparison.referenceLabel}.`
                        : `Saves ${formatCurrency(comparison.difference, currency)} per ${comparison.referenceLabel} compared with the other product.`
                      : comparison.message || "Enter both product prices to compare unit costs."}
                    error={comparison.status === "error"}
                    actions={comparison.status === "ready" && (
                      <>
                        <button className="text-button" type="button" onClick={saveFavorite}>
                          <Icon name="heart" size={15} /> Save favorite
                        </button>
                        <button className="text-button" type="button" onClick={() => shareResult(comparison.summary)}>
                          <Icon name="share" size={15} /> Share
                        </button>
                      </>
                    )}
                  />
                </div>
              )}

              {tab === "savings" && (
                <div className="tool-content" role="tabpanel">
                  <p className="tool-description">Check how much you save when an item is on offer.</p>
                  <div className="fields-grid savings-grid">
                    <label className="field">
                      <span>Original price</span>
                      <div className="input-shell">
                        <span className="currency-symbol">{new Intl.NumberFormat(undefined, { style: "currency", currency, maximumFractionDigits: 0 }).formatToParts(0).find((part) => part.type === "currency")?.value}</span>
                        <input aria-label="Original price" type="number" min="0" step="any" inputMode="decimal" placeholder="0.00" value={savingsForm.original} onChange={(event) => setSavingsForm({ ...savingsForm, original: event.target.value })} />
                      </div>
                    </label>
                    <label className="field">
                      <span>Price you’ll pay</span>
                      <div className="input-shell">
                        <span className="currency-symbol">{new Intl.NumberFormat(undefined, { style: "currency", currency, maximumFractionDigits: 0 }).formatToParts(0).find((part) => part.type === "currency")?.value}</span>
                        <input aria-label="Price you’ll pay" type="number" min="0" step="any" inputMode="decimal" placeholder="0.00" value={savingsForm.given} onChange={(event) => setSavingsForm({ ...savingsForm, given: event.target.value })} />
                      </div>
                    </label>
                  </div>
                  <ResultCard
                    label={savings.status === "error" ? "CHECK YOUR PRICES" : savings.status === "ready" && savings.difference < 0 ? "PRICE INCREASE" : savings.status === "ready" && savings.difference === 0 ? "NO PRICE CHANGE" : "YOU SAVE"}
                    value={savings.status === "ready" ? formatCurrency(Math.abs(savings.difference), currency) : "—"}
                    detail={savings.status === "ready"
                      ? savings.difference > 0
                        ? `${formatAmount(savings.percent)}% off`
                        : savings.difference < 0
                          ? savings.percent === null ? "percentage unavailable" : `${formatAmount(savings.percent)}% more`
                          : "same price"
                      : ""}
                    note={savings.status === "ready"
                      ? `You’ll pay ${formatCurrency(savings.given, currency)} instead of ${formatCurrency(savings.original, currency)}.`
                      : savings.message || "Enter both prices to see the difference."}
                    error={savings.status === "error"}
                    actions={savings.status === "ready" && (
                      <button className="text-button" type="button" onClick={() => shareResult(savings.summary)}>
                        <Icon name="share" size={15} /> Share result
                      </button>
                    )}
                  />
                </div>
              )}
            </section>

            <section className="recent-section">
              <div className="section-heading">
                <div>
                  <p className="section-kicker">YOUR ACTIVITY</p>
                  <h2><Icon name="clock" size={18} /> Recent calculations</h2>
                </div>
                {recents.length > 0 && (
                  <button className="quiet-button" type="button" onClick={() => setRecents([])}>Clear</button>
                )}
              </div>
              {recents.length === 0 ? (
                <p className="empty-state">Your recent calculations will show up here.</p>
              ) : (
                <ul className="activity-list">
                  {recents.slice(0, 5).map((item) => (
                    <li key={item.id}>
                      <button className="activity-item" type="button" onClick={() => restoreRecent(item)}>
                        <span className="activity-icon"><Icon name={item.mode === "compare" ? "compare" : item.mode === "savings" ? "check" : "clock"} size={16} /></span>
                        <span className="activity-copy">
                          <strong>{item.title}</strong>
                          <span>{item.summary}</span>
                        </span>
                        <span className="activity-time">{new Date(item.createdAt).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" })}</span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </main>

          <aside className="side-column">
            <section className="side-card">
              <div className="section-heading">
                <div>
                  <p className="section-kicker">SAVED FOR LATER</p>
                  <h2><Icon name="heart" size={18} /> Favorites</h2>
                </div>
                {favorites.length > 0 && <span className="count-pill">{favorites.length}</span>}
              </div>
              {favorites.length === 0 ? (
                <p className="empty-state">Save a product comparison to find it quickly next time.</p>
              ) : (
                <ul className="favorite-list">
                  {favorites.slice(0, 5).map((favorite) => (
                    <li className="favorite-item" key={favorite.id}>
                      <button type="button" className="favorite-open" onClick={() => loadFavorite(favorite)}>
                        <strong>{favorite.title}</strong>
                        <span>{favorite.summary}</span>
                      </button>
                      <button type="button" className="remove-button" onClick={() => removeFavorite(favorite.id)} aria-label={`Remove ${favorite.title} from favorites`}>
                        <Icon name="close" size={15} />
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </section>
            <p className="privacy-note">Your calculations and favorites stay on this device.</p>
          </aside>
        </div>

        {notice && <div className="toast" role="status">{notice}</div>}
        <footer className="site-footer">QuickPrice <span>·</span> A clearer way to compare.</footer>
      </div>
    </div>
  );
}

function ResultCard({ label, value, detail, note, error = false, actions }) {
  return (
    <section className={`result-card ${error ? "result-error" : ""}`} aria-live="polite">
      <div className="result-content">
        <p className="result-label">{label}</p>
        <div className="result-main">
          <strong>{value}</strong>
          {detail && <span>{detail}</span>}
        </div>
        <p className="result-note">{note}</p>
      </div>
      {actions && <div className="result-actions">{actions}</div>}
    </section>
  );
}

export default App;

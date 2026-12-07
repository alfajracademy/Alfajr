/* Al-Fajr Academy — booking form */
(() => {
  "use strict";

  const ACADEMY_WHATSAPP = "201133161180"; // +20 11 33161180
  const form = document.getElementById("bookingForm");
  if (!form) return;

  const el = (id) => document.getElementById(id);

  const countries = Array.isArray(window.COUNTRIES) ? window.COUNTRIES : [];
  const byIso = new Map(countries.map((c) => [c.c, c]));
  const codeOf = (iso) => String(iso || "").toUpperCase();

  const state = { iso: "EG", name: "مصر", dial: "20", lengths: [10] };
  const eg = byIso.get("EG");
  if (eg) {
    state.name = eg.n;
    state.dial = eg.d;
    state.lengths = eg.l && eg.l.length ? eg.l : [10];
  }

  /* ---------------- elements ---------------- */
  const nameInput = el("bkName");
  const phoneInput = el("bkPhone");
  const phonePrefix = el("bkPhonePrefix");
  const programSelect = el("bkProgram");
  const submitBtn = el("bkSubmit");
  const success = el("bkSuccess");
  const successLink = el("bkSuccessLink");
  const editBtn = el("bkEdit");
  const live = el("bkLive");

  const countryBtn = el("bkCountryBtn");
  const countryPanel = el("bkCountryPanel");
  const countrySearch = el("bkCountrySearch");
  const countryList = el("bkCountryList");
  const countryCode = el("bkCountryCode");
  const countryName = el("bkCountryName");
  const countryDial = el("bkCountryDial");

  const fields = {
    name: { input: nameInput, error: el("bkNameError"), wrap: nameInput ? nameInput.closest(".field") : null },
    country: { input: countryBtn, error: el("bkCountryError"), wrap: countryBtn ? countryBtn.closest(".field") : null },
    phone: { input: phoneInput, error: el("bkPhoneError"), wrap: phoneInput ? phoneInput.closest(".field") : null },
    program: { input: programSelect, error: el("bkProgramError"), wrap: programSelect ? programSelect.closest(".field") : null },
  };

  /* ---------------- helpers ---------------- */
  const normalizeAr = (value) =>
    (value || "")
      .replace(/[\u064B-\u0652\u0670\u0640]/g, "")
      .replace(/[أإآٱ]/g, "ا")
      .replace(/ى/g, "ي")
      .replace(/ة/g, "ه")
      .replace(/ؤ/g, "و")
      .replace(/ئ/g, "ي")
      .toLowerCase()
      .trim();

  const setError = (key, message) => {
    const f = fields[key];
    if (!f) return;
    if (message) {
      f.wrap && f.wrap.classList.add("is-invalid");
      f.input && f.input.setAttribute("aria-invalid", "true");
      if (f.error) {
        f.error.textContent = message;
        f.error.hidden = false;
      }
    } else {
      f.wrap && f.wrap.classList.remove("is-invalid");
      f.input && f.input.removeAttribute("aria-invalid");
      if (f.error) {
        f.error.textContent = "";
        f.error.hidden = true;
      }
    }
  };

  const announce = (message) => {
    if (!live) return;
    live.textContent = "";
    window.setTimeout(() => {
      live.textContent = message;
    }, 60);
  };

  const localDigits = (raw) => {
    let v = String(raw || "").replace(/[^\d+]/g, "");
    if (v.startsWith("+")) v = v.slice(1);
    if (v.startsWith("00")) v = v.slice(2);
    if (state.dial && v.startsWith(state.dial) && v.length > state.dial.length + 5) {
      v = v.slice(state.dial.length);
    }
    return v.replace(/^0+/, "");
  };

  const phoneError = (digits) => {
    if (!digits) return "اكتب رقم الموبايل.";
    if (!/^\d+$/.test(digits)) return "الرقم لازم يكون أرقام فقط.";
    if (state.iso === "EG") {
      if (digits.length !== 10) return "رقم الموبايل المصري ١٠ أرقام (مثال: 1012345678).";
      if (!/^1[0125]\d{8}$/.test(digits)) return "رقم الموبايل يبدأ بـ 10 أو 11 أو 12 أو 15.";
      return "";
    }
    const lengths = state.lengths && state.lengths.length ? state.lengths : null;
    if (lengths) {
      if (!lengths.includes(digits.length)) {
        const shown = lengths.join(" أو ");
        return "طول الرقم في " + state.name + " لازم يكون " + shown + " أرقام.";
      }
      return "";
    }
    if (digits.length < 6 || digits.length > 15) return "طول الرقم غير صحيح.";
    return "";
  };

  const updatePrefix = () => {
    if (phonePrefix) phonePrefix.textContent = "+" + state.dial;
    if (phoneInput) phoneInput.placeholder = state.iso === "EG" ? "1012345678" : "بدون كود الدولة";
    if (countryCode) countryCode.textContent = codeOf(state.iso);
    if (countryName) countryName.textContent = state.name;
    if (countryDial) countryDial.textContent = "+" + state.dial;
  };

  /* ---------------- country picker ---------------- */
  let options = [];

  const renderOptions = (query) => {
    if (!countryList) return;
    const q = normalizeAr(query);
    const qDigits = (query || "").replace(/[^\d]/g, "");
    const matches = countries.filter((c) => {
      if (!q) return true;
      if (normalizeAr(c.n).includes(q)) return true;
      if (c.c.toLowerCase().includes(q)) return true;
      if (qDigits && c.d.startsWith(qDigits)) return true;
      return false;
    });

    countryList.innerHTML = "";
    options = [];

    if (!matches.length) {
      const empty = document.createElement("li");
      empty.className = "country__empty";
      empty.textContent = "مفيش دولة بالاسم ده.";
      countryList.appendChild(empty);
      return;
    }

    const frag = document.createDocumentFragment();
    matches.forEach((c) => {
      const item = document.createElement("li");
      const button = document.createElement("button");
      button.type = "button";
      button.className = "country__option";
      button.setAttribute("role", "option");
      button.setAttribute("aria-selected", c.c === state.iso ? "true" : "false");
      button.dataset.iso = c.c;

      const flag = document.createElement("span");
      flag.className = "country__code";
      flag.textContent = codeOf(c.c);

      const nm = document.createElement("span");
      nm.className = "country__name";
      nm.textContent = c.n;

      const dl = document.createElement("span");
      dl.className = "country__dial";
      dl.textContent = "+" + c.d;

      button.append(flag, nm, dl);
      item.appendChild(button);
      frag.appendChild(item);
      options.push(button);
    });

    countryList.appendChild(frag);
  };

  const openPanel = () => {
    if (!countryPanel || !countryBtn) return;
    countryPanel.hidden = false;
    countryBtn.setAttribute("aria-expanded", "true");
    renderOptions("");
    if (countrySearch) {
      countrySearch.value = "";
      countrySearch.focus();
    }
  };

  const closePanel = () => {
    if (!countryPanel || !countryBtn) return;
    countryPanel.hidden = true;
    countryBtn.setAttribute("aria-expanded", "false");
  };

  const chooseCountry = (iso) => {
    const c = byIso.get(iso);
    if (!c) return;
    state.iso = c.c;
    state.name = c.n;
    state.dial = c.d;
    state.lengths = c.l && c.l.length ? c.l : [];
    updatePrefix();
    closePanel();
    setError("country", "");
    if (phoneInput && phoneInput.value.trim()) {
      setError("phone", phoneError(localDigits(phoneInput.value)));
    }
    countryBtn && countryBtn.focus();
  };

  if (countryBtn && countryPanel) {
    countryBtn.addEventListener("click", () => {
      if (countryPanel.hidden) openPanel();
      else closePanel();
    });

    countrySearch &&
      countrySearch.addEventListener("input", () => renderOptions(countrySearch.value));

    countrySearch &&
      countrySearch.addEventListener("keydown", (event) => {
        if (event.key === "Enter") {
          event.preventDefault();
          if (options.length) options[0].click();
        } else if (event.key === "Escape") {
          event.preventDefault();
          closePanel();
          countryBtn.focus();
        }
      });

    countryList &&
      countryList.addEventListener("click", (event) => {
        const button = event.target.closest(".country__option");
        if (button) chooseCountry(button.dataset.iso);
      });

    document.addEventListener("click", (event) => {
      if (countryPanel.hidden) return;
      if (countryPanel.contains(event.target) || countryBtn.contains(event.target)) return;
      closePanel();
    });

    document.addEventListener("keydown", (event) => {
      if (event.key === "Escape" && !countryPanel.hidden) {
        closePanel();
        countryBtn.focus();
      }
    });
  }

  /* ---------------- validation ---------------- */
  const validateName = () => {
    const value = nameInput ? nameInput.value.trim() : "";
    if (!value) return "اكتب اسمك.";
    if (value.length < 3) return "الاسم قصير جدًا.";
    if (!/[\u0600-\u06FFA-Za-z]/.test(value)) return "اكتب الاسم بحروف.";
    return "";
  };

  const validateProgram = () => {
    const value = programSelect ? programSelect.value : "";
    if (!value) return "اختر البرنامج.";
    return "";
  };

  const validatePhone = () => phoneError(localDigits(phoneInput ? phoneInput.value : ""));

  const runValidation = () => {
    const results = {
      name: validateName(),
      phone: validatePhone(),
      program: validateProgram(),
    };
    Object.keys(results).forEach((key) => setError(key, results[key]));
    const firstBad = ["name", "phone", "program"].find((key) => results[key]);
    return firstBad;
  };

  nameInput && nameInput.addEventListener("blur", () => setError("name", validateName()));
  phoneInput &&
    phoneInput.addEventListener("input", () => {
      if (fields.phone.wrap && fields.phone.wrap.classList.contains("is-invalid")) {
        setError("phone", validatePhone());
      }
    });
  phoneInput && phoneInput.addEventListener("blur", () => setError("phone", validatePhone()));
  programSelect &&
    programSelect.addEventListener("change", () => setError("program", validateProgram()));

  /* ---------------- submit ---------------- */
  const buildMessage = (fullNumber) => {
    const lines = [
      "السلام عليكم، أرغب في حجز حصة في أكاديمية الفجر.",
      "",
      "الاسم: " + nameInput.value.trim(),
      "رقم الموبايل: " + fullNumber,
      "الدولة: " + state.name,
      "البرنامج: " + programSelect.value,
    ];
    return lines.join("\n");
  };

  form.addEventListener("submit", (event) => {
    event.preventDefault();
    const firstBad = runValidation();
    if (firstBad) {
      const target = fields[firstBad].input;
      target && target.focus();
      announce("فيه بيانات ناقصة أو غير صحيحة، راجع الحقول المعلّمة.");
      return;
    }

    const digits = localDigits(phoneInput.value);
    const fullNumber = "+" + state.dial + " " + digits;
    const url =
      "https://wa.me/" +
      ACADEMY_WHATSAPP +
      "?text=" +
      encodeURIComponent(buildMessage(fullNumber));

    if (successLink) successLink.href = url;
    if (success) {
      success.hidden = false;
      success.scrollIntoView({ behavior: "smooth", block: "center" });
    }
    announce("تم تجهيز حجزك، اضغط إرسال في واتساب ليصل للأكاديمية.");

    const opened = window.open(url, "_blank", "noopener");
    if (!opened) {
      // popup blocked: the success panel keeps a working link
      if (submitBtn) submitBtn.textContent = "افتح واتساب وأرسل الحجز";
    }
  });

  editBtn &&
    editBtn.addEventListener("click", () => {
      if (success) success.hidden = true;
      nameInput && nameInput.focus();
    });

  updatePrefix();
  if (countryBtn) countryBtn.setAttribute("aria-expanded", "false");
})();

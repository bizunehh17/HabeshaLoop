(() => {
  const q = (id) => document.getElementById(id);
  const modal = document.createElement("dialog");
  modal.id = "hlAI";
  modal.setAttribute("aria-labelledby", "aiHeading");
  document.body.append(modal);
  let epoch = 0;
  modal.onclose = () => {
    epoch++;
    modal.replaceChildren();
  };
  window.addEventListener("hl-user-change", () => {
    modal.close();
    if (editing?.owner) q("postDialog").close();
  });
  function add(parent, tag, text = "", cls = "") {
    const el = document.createElement(tag);
    el.textContent = text;
    el.className = cls;
    parent.append(el);
    return el;
  }
  function button(parent, label, fn, primary = false) {
    const el = add(parent, "button", label, primary ? "btn" : "btn ghost");
    el.type = "button";
    el.onclick = fn;
    return el;
  }
  function field(parent, label, value = "", options = null, rows = 0) {
    const box = add(parent, "label", label);
    const el = add(
      box,
      options ? "select" : rows ? "textarea" : "input",
      "",
      "field",
    );
    if (options) for (const entry of options) el.add(new Option(entry, entry));
    if (rows) el.rows = rows;
    el.value = value;
    el.dir = "auto";
    return el;
  }
  function start(title) {
    modal.replaceChildren();
    const heading = add(modal, "div", "", "dialog-head");
    add(heading, "h2", title).id = "aiHeading";
    button(heading, "Cancel", () => modal.close());
    modal.showModal();
    return ++epoch;
  }
  const tools = {
    generate: "Generate with AI",
    improve: "Improve My Description",
    grammar: "Fix Grammar",
    professional: "Make It Professional",
    expand: "Expand Description",
    shorten: "Shorten Description",
    translate: "Translate Listing",
    keywords: "Generate Keywords",
    chat: "Ask HabeshaAI",
  };
  const languages = [
    "English",
    "Amharic",
    "Afaan Oromoo",
    "Tigrinya",
    "Somali",
    "Arabic",
  ];
  const styles = [
    "Professional",
    "Friendly",
    "Business-oriented",
    "Persuasive",
    "Formal",
    "Community-focused",
    "Simple and easy to understand",
    "Luxury and premium",
  ];
  function open(chat) {
    if (!window.HLCloud?.user) return window.HLAuthOpen ? window.HLAuthOpen() : q("accountNav").click();
    const current = start("✦ HabeshaAI Assistance");
    add(modal, "h3", "Your Smart Assistant for Better Listings.");
    add(
      modal,
      "p",
      "Create, improve, and translate your listings with free AI-powered assistance.",
      "muted",
    );
    const controls = add(modal, "div", "", "gridAI");
    const mode = field(
      controls,
      "Task",
      chat ? tools.chat : tools.generate,
      Object.values(tools),
    );
    const style = field(controls, "Writing style", styles[0], styles);
    const target = field(controls, "Write in", "English", languages);
    const second = field(controls, "Also include", "One language", [
      "One language",
      ...languages,
    ]);
    const options = Array.from(q("postCat").options, (o) => o.value);
    const category = field(
      modal,
      "Listing category",
      chat ? "Help me choose" : q("postCat").value,
      ["Help me choose", ...options],
    );
    const timeline = add(modal, "section");
    timeline.setAttribute("role", "log");
    const suggestion = add(timeline, "p", "", "pane reply");
    const score = add(modal, "div", "", "pane");
    const notes = field(
      modal,
      chat
        ? "Ask about your listing or HabeshaLoop"
        : "Details or existing text",
      chat ? "" : q("description").value,
      null,
      4,
    );
    notes.maxLength = 10000;
    notes.placeholder = "Describe your offer or answer a follow-up question…";
    const memory = [];
    let previousDraft = "";
    function assess() {
      const c = category.value;
      const tutor = c === "Education & Tutoring";
      const rental = ["Rentals", "Real Estate"].includes(c);
      const service =
        /Services|Personal Care|Businesses|Restaurants|Catering/.test(c);
      suggestion.textContent = tutor
        ? "What subject and level do you teach? Online or in person?"
        : rental
          ? "Where is the property? Include bedrooms, bathrooms, rent, utilities, parking and availability."
          : service
            ? "What do you offer, where, and how can customers book?"
            : c === "Jobs"
              ? "What are the role, duties, schedule and pay?"
              : c === "Events"
                ? "What is happening, when and where?"
                : "What would you like to list? I can help choose a category or improve an existing draft.";
      score.replaceChildren();
      if (chat) return;
      const text = (notes.value || previousDraft || memory.join(" ")).trim();
      const checks = [
        ["a descriptive title", q("title").value.trim().length >= 8],
        ["category", options.includes(c)],
        ["city and state", q("location").value.trim() && q("postState").value],
        ["more details and features", text.length >= 60],
      ];
      if (c !== "Community")
        checks.push([
          "price or rate if applicable",
          q("price").value.trim() || /[$€£]|\bfree\b/i.test(text),
        ]);
      if (c !== "Jobs")
        checks.push([
          "a relevant photo",
          editing?.image || q("listingImage").files.length,
        ]);
      if (service)
        checks.push(
          ["service area", /serving|area|online|virtual/i.test(text)],
          ["business hours", /hours|open|am\b|pm\b/i.test(text)],
        );
      if (tutor)
        checks.push(["lesson format", /online|virtual|in.person/i.test(text)]);
      const missing = checks.filter((x) => !x[1]).map((x) => x[0]);
      const n = Math.round(100 * (1 - missing.length / checks.length));
      add(score, "strong", "Draft completeness · " + n + "/100");
      const bar = add(score, "progress");
      bar.max = 100;
      bar.value = n;
      if (missing.length)
        add(score, "p", "Consider adding " + missing.join(", ") + ".");
      add(
        score,
        "small",
        "Field coverage only. This does not assess credibility, certification or engagement. " +
          (service
            ? "Consider a public website and booking details in your final listing."
            : ""),
      );
    }
    assess();
    notes.oninput = category.onchange = assess;
    add(
      modal,
      "small",
      chat
        ? "Only your chat text and category are shared with the AI provider. Omit personal data."
        : "Sending shares your notes, title, category, service, location and price with the AI provider. Omit personal data. Photos stay here.",
    );
    const actions = add(modal, "div", "", "rowAI");
    const status = add(modal, "p");
    status.setAttribute("role", "status");
    const preview = add(modal, "section");
    const go = button(actions, "Send", () => submit(false), true);
    mode.onchange = () => {
      go.textContent = mode.value === tools.chat ? "Send" : mode.value;
    };
    mode.onchange();
    const retry = button(actions, "Try Again", () => submit(true));
    retry.hidden = true;
    button(actions, "Cancel", () => modal.close());
    let last;
    go.disabled=true;
    controls.hidden=true;
    go.hidden=true;
    status.textContent="Checking AI availability…";
    window.HLCloud.assistant({action:"availability"}).then(result=>{
      if(current!==epoch||!modal.open)return;
      if(!result?.available) return manual();
      controls.hidden=false;
      go.hidden=false;
      go.disabled=false;
      status.textContent="";
    }).catch(manual);
    function manual(){
      if(current!==epoch||!modal.open)return;
      status.textContent="AI is offline. Use the category prompts to write your own draft. No text is sent to an AI provider.";
      notes.placeholder="Write your listing here…";
      notes.maxLength=1000;
      const use=button(actions,"Use my draft",()=>{
        const desc=notes.value.trim();
        if(!desc||desc.length>1000){notes.focus();return}
        if(chat&&q("description").value&&!confirm("Replace your current draft?"))return;
        if(options.includes(category.value)){
          q("postCat").value=category.value;
          syncPostService();
        }
        q("description").value=desc;
        modal.close();
        if(!q("postDialog").open)q("postBottom").click();
        q("description").focus();
      },true);
      actions.prepend(use);
      controls.remove();
      go.remove();
      score.hidden=chat;
    }
    async function submit(repeat) {
      if (go.disabled) return;
      const message = notes.value.trim();
      if (!repeat && !message && !q("title").value.trim() && !memory.length) {
        status.textContent = "Add some facts or ask a question first.";
        return;
      }
      const facts = ["Category " + category.value];
      if (!chat) facts.push(...lessonInfo());
      if (!chat)
        for (const [name, id] of Object.entries({
          Title: "title",
          Service: "postService",
          City: "location",
          State: "postState",
          Price: "price",
        })) {
          if (q(id).value) facts.push(name + " " + q(id).value);
        }
      const action = Object.keys(tools).find((k) => tools[k] === mode.value);
      if (previousDraft && message)
        facts.push("Previous draft for editing only: " + previousDraft);
      const body = repeat
        ? last
        : {
            action,
            style: style.value,
            languages: [
              ...new Set([
                target.value,
                ...(second.selectedIndex ? [second.value] : []),
              ]),
            ],
            options,
            facts,
            notes: [...memory, message].join("\n"),
          };
      last = body;
      go.disabled = retry.disabled = true;
      notes.disabled = true;
      status.textContent = "Working on your request…";
      try {
        const { output } = await window.HLCloud.assistant(body);
        if (current !== epoch || !modal.open) return;
        status.textContent = "";
        if (output.description) previousDraft = output.description;
        if (!repeat && message) {
          add(timeline, "p", message, "pane mine").dir = "auto";
          memory.push(message);
          notes.value = "";
        }
        assess();
        if (output.reply)
          add(timeline, "p", output.reply, "pane reply").dir = "auto";
        if (output.reply && !output.description && !output.keywords) {
          memory.push("Question for context only: " + output.reply);
          notes.disabled = false;
          notes.focus();
        }
        preview.replaceChildren();
        if (output.description || output.keywords) showDraft(output);
        else timeline.lastChild.scrollIntoView({ block: "nearest" });
      } catch (e) {
        status.textContent = e.message;
      } finally {
        go.disabled = retry.disabled = notes.disabled = false;
        retry.hidden = false;
      }
    }
    function showDraft(out) {
      add(preview, "h3", "Review your draft");
      add(
        preview,
        "p",
        "Verify every fact and translation. Only the description and any fields you select will transfer. Nothing is published here.",
      );
      const fields = {};
      const labels = {
        title: "Title",
        description: "Description",
        short: "Short description",
        features: "Features and benefits",
        category: "Suggested category",
        subcategory: "Suggested subcategory",
        keywords: "Keywords and tags",
        cta: "Call to action",
        seo: "SEO summary",
      };
      for (const [key, label] of Object.entries(labels))
        if (out[key])
          fields[key] = field(
            preview,
            label,
            out[key],
            key === "category" ? options : null,
            key === "description" ? 7 : 2,
          );
      const include = {};
      for (const key of ["title", "category", "keywords"])
        if (fields[key]) {
          const box = add(
            preview,
            "label",
            " Include " + labels[key].toLowerCase(),
          );
          include[key] = document.createElement("input");
          include[key].type = "checkbox";
          box.prepend(include[key]);
          include[key].checked = !fields.description && key === "keywords";
        }
      const row = add(preview, "div", "", "rowAI");
      const feedback = add(preview, "p");
      feedback.setAttribute("role", "status");
      button(
        row,
        fields.description ? "Use This Description" : "Append keywords",
        () => {
          if (current !== epoch || !window.HLCloud?.user) return;
          const desc = [
            fields.description?.value ?? q("description").value,
            include.keywords?.checked ? fields.keywords.value : "",
          ]
            .filter(Boolean)
            .join("\n");
          if (
            !desc.trim() ||
            desc.length > 1000 ||
            (include.title?.checked && fields.title.value.length > 80)
          ) {
            feedback.textContent =
              "Use up to 80 title characters and 1–1,000 description characters.";
            return;
          }
          if (
            chat &&
            q("description").value &&
            !confirm("Replace the current form description?")
          )
            return;
          if (include.title?.checked) q("title").value = fields.title.value;
          if (include.category?.checked) {
            q("postCat").value = fields.category.value;
            syncPostService();
            if (
              fields.subcategory?.value &&
              Array.from(q("postService").options).some(
                (o) => o.value === fields.subcategory.value,
              )
            )
              q("postService").value = fields.subcategory.value;
          }
          q("description").value = desc;
          modal.close();
          if (!q("postDialog").open) q("postBottom").click();
          q("description").focus();
        },
        true,
      );
      button(row, "Regenerate", () => submit(true));
      button(row, "Edit", () => {
        const f = fields.description || fields.keywords;
        f.focus();
        f.select();
      });
      button(row, "Copy", async () => {
        try {
          await navigator.clipboard.writeText(
            Object.values(fields)
              .map((f) => f.value)
              .join("\n\n"),
          );
          feedback.textContent = "Copied.";
        } catch {
          feedback.textContent = "Select the text and copy manually.";
        }
      });
      button(row, "Cancel", () => modal.close());
      preview.scrollIntoView({ block: "start" });
    }
  }
  q("aiStart").onclick = () => open(false);
  q("aiChat").onclick = () => open(true);
  q("aiManage").onclick = async () => {
    const current = start("HabeshaAI administration");
    const status = add(modal, "p", "Loading…");
    status.setAttribute("role", "status");
    const panel = add(modal, "div");
    async function refresh(settings) {
      try {
        const data = await window.HLCloud.assistant(
          settings ? { action: "settings", settings } : { action: "stats" },
        );
        if (epoch !== current) return;
        panel.replaceChildren();
        status.textContent = settings ? "Settings saved." : "";
        const cfg = data.settings;
        add(
          panel,
          "p",
          cfg.provider +
            " · " +
            (data.configured
              ? "Key configured"
              : "Provider unavailable or model disallowed") +
            " · " +
            (data.last
              ? data.last.result + " at " + data.last.time
              : "No requests yet"),
        );
        const stats = add(panel, "div", "", "gridAI");
        for (const [name, k] of Object.entries({
          "All requests": "total",
          "Today (UTC)": "today",
          "This month": "month",
          "Active users this month": "active_month",
          Generated: "generated",
          Translations: "translations",
          Failed: "failed",
          "Blocked outputs": "blocked",
          Tokens: "tokens",
        }))
          add(stats, "div", name + " · " + data[k], "pane");
        add(
          panel,
          "p",
          "Estimated API cost $" + data.estimatedUSD + " · Free-only mode",
        );
        add(
          panel,
          "p",
          Object.entries(data.features || {})
            .sort((a, b) => b[1] - a[1])
            .map(([k, n]) => k + " " + n)
            .join(" · "),
        );
        const form = add(panel, "form");
        const enabled = field(form, "Enable AI");
        enabled.type = "checkbox";
        enabled.checked = cfg.enabled;
        enabled.className = "";
        const inputs = {
          provider: field(form, "Provider", cfg.provider, [
            "openrouter",
            "groq",
          ]),
          model: field(form, "Free model ID", cfg.model),
        };
        const grid = add(form, "div", "", "gridAI");
        for (const [key, [label, min, max]] of Object.entries({
          per_minute: ["Per user per minute", 1, 30],
          per_day: ["Per user per day", 1, 500],
          platform_day: ["Platform daily", 1, 50000],
          platform_month: ["Platform monthly", 1, 500000],
          input_chars: ["Input characters", 500, 10000],
          output_tokens: ["Output tokens", 300, 4000],
        })) {
          const el = (inputs[key] = field(grid, label, cfg[key]));
          el.type = "number";
          el.required = true;
          el.min = min;
          el.max = max;
        }
        const save = add(form, "button", "Save settings", "btn");
        form.onsubmit = async (e) => {
          e.preventDefault();
          save.disabled = true;
          const next = { enabled: enabled.checked };
          for (const [k, v] of Object.entries(inputs))
            next[k] = v.type === "number" ? v.valueAsNumber : v.value.trim();
          await refresh(next);
          save.disabled = false;
        };
      } catch (e) {
        status.textContent = e.message;
        status.scrollIntoView();
      }
    }
    await refresh();
  };
})();

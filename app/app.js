/* ========= Theme ========= */
    const THEME_KEY = "ddbm_theme";
    const themeToggleBtn = document.getElementById("themeToggle");
    function setTheme(mode){
      document.documentElement.setAttribute("data-bs-theme", mode);
      localStorage.setItem(THEME_KEY, mode);
      themeToggleBtn.innerText = (mode === "dark") ? "☀️ Light" : "🌙 Dark";
      themeToggleBtn.setAttribute("aria-pressed", mode === "dark" ? "true" : "false");
    }
    (function(){
      const s = localStorage.getItem(THEME_KEY);
      if(s === "light" || s === "dark") setTheme(s);
      else setTheme(window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light");
    })();
    themeToggleBtn.addEventListener("click", ()=>{
      const cur = document.documentElement.getAttribute("data-bs-theme") || "light";
      setTheme(cur === "light" ? "dark" : "light");
    });

    /* ========= Storage / Model ========= */
    const LS_KEY    = "ddbm_sections_v15";  // Updated version for sidebar collapse state
    const TASKS_KEY = "ddbm_tasks_v1";
    const NOTES_KEY = "ddbm_notes_v2";      // structured notes array
    const BACKUP_KEY = "ddbm_autobackup_v1"; // Auto-backup key

    let sections = readModel();
    let tasks    = readTasks();
    let notesArr = readNotes();

    function uid(){ return (self.crypto?.randomUUID?.() || ("id-"+Date.now()+"-"+Math.random().toString(16).slice(2))); }
    function readModel(){
      try{
        const raw = JSON.parse(localStorage.getItem(LS_KEY));
        if(Array.isArray(raw)) return normalize(raw);
      }catch{}
      return normalize([
        { id: uid(), title: "AI / Tools", desc: "", collapsed: false, sidebarCollapsed: false, bookmarks: [
          { id: uid(), title: "ChatGPT", url: "https://chat.openai.com", desc: "AI chatbot" },
          { id: uid(), title: "Claude", url: "https://claude.ai", desc: "AI assistant" }
        ] },
        { id: uid(), title: "Work",      desc: "", collapsed: false, sidebarCollapsed: false, bookmarks: [] },
        { id: uid(), title: "Personal",  desc: "", collapsed: false, sidebarCollapsed: false, bookmarks: [] }
      ]);
    }
    function save(){ 
      localStorage.setItem(LS_KEY, JSON.stringify(sections)); 
      triggerBackup(); // Save backup after any data change
    }

    function readTasks(){ try{ const raw = JSON.parse(localStorage.getItem(TASKS_KEY)); if(Array.isArray(raw)) return raw; }catch{} return []; }
    function saveTasks(){ 
      localStorage.setItem(TASKS_KEY, JSON.stringify(tasks)); 
      triggerBackup(); // Save backup after any data change
    }

    function readNotes(){
      try {
        const raw = localStorage.getItem(NOTES_KEY);
        if(!raw){
          const old = localStorage.getItem("ddbm_notes_v1"); // legacy string
          if(old && typeof old === 'string'){
            const migrated = [{ id: uid(), title: "Imported note", html: escapeHtml(old).replace(/\n/g,'<br>'), color: "#fff8b3", savedAt: nowSingapore(), pinned: false }];
            localStorage.setItem(NOTES_KEY, JSON.stringify(migrated));
            return migrated;
          }
          return [];
        }
        const parsed = JSON.parse(raw);
        return (Array.isArray(parsed) ? parsed : []).map(n => ({ ...n, pinned: !!n.pinned }));
      } catch { return []; }
    }
    function saveNotes(){ 
      localStorage.setItem(NOTES_KEY, JSON.stringify(notesArr)); 
      triggerBackup(); // Save backup after any data change
    }

    // Normalize and de-dupe by URL in each section
    function normalize(data){
      return data.map(sec=>{
        const id = sec.id || uid();
        const title = (sec.title||"Untitled").toString();
        const desc = (sec.desc||"").toString();
        const collapsed = !!sec.collapsed;
        // Add sidebar collapse state with smart defaults:
        // - Collapsed if >5 bookmarks, expanded otherwise
        const sidebarCollapsed = typeof sec.sidebarCollapsed === 'boolean' 
          ? sec.sidebarCollapsed 
          : (sec.bookmarks?.length || 0) > 5;
        
        const seen = new Map();
        const bookmarks = (sec.bookmarks||[]).reduce((arr,b)=>{
          const title = (b.title||"").toString().trim() || domainFromUrl(b.url||"");
          const url = coerceHttpUrl((b.url||"").toString().trim());
          const desc = (b.desc||"").toString();
          if(!/^https?:\/\//i.test(url)) return arr;
          const key = url.toLowerCase();
          if(!seen.has(key)) { seen.set(key,true); arr.push({ id: b.id||uid(), title, url, desc }); }
          return arr;
        }, []);
        return { id, title, desc, collapsed, sidebarCollapsed, bookmarks };
      });
    }

    /* ========= Auto Backup Functionality ========= */
    function createBackup() {
      try {
        const backupData = {
          timestamp: new Date().toISOString(),
          sections: JSON.parse(localStorage.getItem(LS_KEY) || '[]'),
          tasks: JSON.parse(localStorage.getItem(TASKS_KEY) || '[]'),
          notes: JSON.parse(localStorage.getItem(NOTES_KEY) || '[]')
        };
        localStorage.setItem(BACKUP_KEY, JSON.stringify(backupData));
        console.log('Auto-backup created:', backupData.timestamp);
      } catch (error) {
        console.error('Failed to create backup:', error);
      }
    }

    // Create backup every 60 seconds
    setInterval(createBackup, 60 * 1000);

    // Trigger backup immediately when data changes
    function triggerBackup() {
      // Use setTimeout to avoid multiple backups in quick succession
      if (!window.backupTimeout) {
        window.backupTimeout = setTimeout(() => {
          createBackup();
          window.backupTimeout = null;
        }, 1000);
      }
    }

    function restoreFromBackup() {
      try {
        const backupStr = localStorage.getItem(BACKUP_KEY);
        if (!backupStr) {
          alert('No auto-backup found.');
          return false;
        }
        
        const backup = JSON.parse(backupStr);
        
        // Validate backup structure
        if (!backup.sections || !backup.tasks || !backup.notes) {
          alert('Invalid backup format.');
          return false;
        }
        
        // Update storage with backup data
        localStorage.setItem(LS_KEY, JSON.stringify(backup.sections));
        localStorage.setItem(TASKS_KEY, JSON.stringify(backup.tasks));
        localStorage.setItem(NOTES_KEY, JSON.stringify(backup.notes));
        
        // Update in-memory data
        sections = normalize(backup.sections);
        tasks = backup.tasks;
        notesArr = backup.notes;
        
        // Refresh UI
        render();
        alert('Successfully restored from backup created on: ' + new Date(backup.timestamp).toLocaleString());
        return true;
      } catch (error) {
        console.error('Failed to restore from backup:', error);
        alert('Failed to restore from backup: ' + error.message);
        return false;
      }
    }

    // Check if data is empty
    function isDataEmpty() {
      return (
        sections.length === 0 || 
        sections.every(sec => sec.bookmarks.length === 0)
      ) && tasks.length === 0 && notesArr.length === 0;
    }

    // Check for backup on startup and prompt if needed
    function checkBackupOnStartup() {
      if (isDataEmpty() && localStorage.getItem(BACKUP_KEY)) {
        if (confirm('It looks like your bookmark data is empty, but we found an auto-backup. Would you like to restore it?')) {
          restoreFromBackup();
        }
      }
    }

    // Add event listener for manual restore
    document.getElementById('restoreBackupBtn').addEventListener('click', (e) => {
      e.preventDefault();
      if (confirm('Are you sure you want to restore from the latest auto-backup? This will overwrite your current data.')) {
        restoreFromBackup();
      }
    });

    /* ========= Helpers ========= */
    function domainFromUrl(urlStr){ try{ return new URL(urlStr).hostname; }catch{ return urlStr; } }
    function faviconUrl(urlStr){ const host=domainFromUrl(urlStr); return `https://www.google.com/s2/favicons?domain=${encodeURIComponent(host)}&sz=32`; }
    function escapeHtml(s){ return s.replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c])); }
    function coerceHttpUrl(value){
      if (!value) return '';
      const s = value.trim();
      if (/^https?:\/\//i.test(s)) return s;
      if (/^[\w.-]+\.[a-z]{2,}(\/|$)/i.test(s)) return 'https://' + s;
      return s;
    }
    function htmlToText(html){ const tmp = document.createElement('div'); tmp.innerHTML = html; return tmp.textContent.replace(/\s+/g,' ').trim(); }
    function nowSingapore(){
      const d = new Date();
      const fmt = new Intl.DateTimeFormat('en-SG', {
        timeZone: 'Asia/Singapore',
        year: 'numeric', month: '2-digit', day: '2-digit',
        hour: '2-digit', minute: '2-digit', hour12: false
      });
      const parts = fmt.formatToParts(d);
      const map = Object.fromEntries(parts.filter(p=>p.type!=="literal").map(p=>[p.type,p.value]));
      return `${map.year}-${map.month}-${map.day} ${map.hour}:${map.minute} GMT+8`;
    }

    /* ========= Global Search Functionality ========= */
    const globalSearch = document.getElementById('globalSearch');
    const searchResults = document.getElementById('searchResults');
    const resultsList = document.getElementById('resultsList');
    const resultsCount = document.getElementById('resultsCount');
    const searchClear = document.getElementById('searchClear');
    const resultsTabs = document.querySelectorAll('.results-tab');
    let activeSearchType = 'all';

    // Highlight search terms in text
    function highlightText(text, query) {
      if (!query) return text;
      const regex = new RegExp(`(${escapeRegExp(query)})`, 'gi');
      return text.replace(regex, '<span class="search-highlight">$1</span>');
    }

    // Escape special regex characters
    function escapeRegExp(str) {
      return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    }

    // Generate excerpt with highlighted terms
    function generateExcerpt(text, query, maxLength = 150) {
      if (!query) return text.length > maxLength ? text.substring(0, maxLength) + '...' : text;
      
      const lowerText = text.toLowerCase();
      const lowerQuery = query.toLowerCase();
      const index = lowerText.indexOf(lowerQuery);
      
      if (index === -1) {
        return text.length > maxLength ? text.substring(0, maxLength) + '...' : text;
      }
      
      // Calculate start and end positions for excerpt
      const start = Math.max(0, index - 50);
      const end = Math.min(text.length, index + query.length + 100);
      
      let excerpt = text.substring(start, end);
      if (start > 0) excerpt = '...' + excerpt;
      if (end < text.length) excerpt += '...';
      
      return highlightText(excerpt, query);
    }

    // Search across all content types
    function performSearch(query) {
      if (!query.trim()) {
        searchResults.classList.add('d-none');
        return;
      }
      
      const results = [];
      const lowerQuery = query.toLowerCase();
      
      // Search sections
      sections.forEach(section => {
        const matchesTitle = section.title.toLowerCase().includes(lowerQuery);
        const matchesDesc = section.desc.toLowerCase().includes(lowerQuery);
        
        if (matchesTitle || matchesDesc) {
          results.push({
            type: 'sections',
            id: section.id,
            title: section.title,
            excerpt: section.desc || `Contains ${section.bookmarks.length} bookmark(s)`,
            object: section
          });
        }
      });
      
      // Search bookmarks
      sections.forEach(section => {
        section.bookmarks.forEach(bookmark => {
          const matchesTitle = bookmark.title.toLowerCase().includes(lowerQuery);
          const matchesUrl = bookmark.url.toLowerCase().includes(lowerQuery);
          const matchesDesc = bookmark.desc.toLowerCase().includes(lowerQuery);
          
          if (matchesTitle || matchesUrl || matchesDesc) {
            results.push({
              type: 'bookmarks',
              id: bookmark.id,
              title: bookmark.title,
              excerpt: bookmark.desc || bookmark.url,
              context: section.title,
              object: bookmark
            });
          }
        });
      });
      
      // Search notes
      notesArr.forEach(note => {
        const textContent = htmlToText(note.html);
        const matchesTitle = note.title.toLowerCase().includes(lowerQuery);
        const matchesContent = textContent.toLowerCase().includes(lowerQuery);
        
        if (matchesTitle || matchesContent) {
          results.push({
            type: 'notes',
            id: note.id,
            title: note.title,
            excerpt: textContent,
            object: note
          });
        }
      });
      
      // Search tasks
      tasks.forEach(task => {
        if (task.text.toLowerCase().includes(lowerQuery)) {
          results.push({
            type: 'tasks',
            id: task.id,
            title: task.text,
            excerpt: task.done ? 'Completed task' : 'Incomplete task',
            object: task
          });
        }
      });
      
      displayResults(results, query);
    }

    // Display search results
    function displayResults(results, query) {
      // Filter results based on active tab
      const filteredResults = activeSearchType === 'all' 
        ? results 
        : results.filter(result => result.type === activeSearchType);
      
      // Update results count
      resultsCount.textContent = `${filteredResults.length} ${filteredResults.length === 1 ? 'result' : 'results'}`;
      
      // Clear previous results
      resultsList.innerHTML = '';
      
      if (filteredResults.length === 0) {
        resultsList.innerHTML = `
          <li class="no-results">
            No ${activeSearchType !== 'all' ? activeSearchType + ' ' : ''}results found for "${escapeHtml(query)}"
          </li>
        `;
        searchResults.classList.remove('d-none');
        return;
      }
      
      // Group and display results
      const typeMap = {
        'sections': 'Section',
        'bookmarks': 'Bookmark',
        'notes': 'Note',
        'tasks': 'Task'
      };
      
      filteredResults.forEach(result => {
        const li = document.createElement('li');
        li.className = 'search-result-item';
        li.dataset.type = result.type;
        li.dataset.id = result.id;
        
        li.innerHTML = `
          <div class="result-type">${typeMap[result.type]} ${result.context ? `- In ${result.context}` : ''}</div>
          <div class="result-title">${highlightText(escapeHtml(result.title), query)}</div>
          <div class="result-excerpt">${generateExcerpt(escapeHtml(result.excerpt), query)}</div>
        `;
        
        // Add click handler for result
        li.addEventListener('click', () => handleResultClick(result));
        
        resultsList.appendChild(li);
      });
      
      searchResults.classList.remove('d-none');
    }

    // Handle result item click
    function handleResultClick(result) {
      searchResults.classList.add('d-none');
      globalSearch.value = '';
      searchClear.classList.remove('visible');
      
      switch (result.type) {
        case 'sections':
          // Scroll to section
          scrollToSectionId(result.id);
          break;
          
        case 'bookmarks':
          // Find the section containing this bookmark
          const section = sections.find(s => s.bookmarks.some(b => b.id === result.id));
          if (section) {
            scrollToSectionId(section.id);
            // Highlight the bookmark briefly
            setTimeout(() => {
              const bookmarkEl = document.querySelector(`.bookmark-card[data-bm-id="${result.id}"]`);
              if (bookmarkEl) {
                bookmarkEl.style.boxShadow = '0 0 0 2px var(--bs-primary)';
                setTimeout(() => {
                  bookmarkEl.style.boxShadow = '';
                }, 2000);
              }
            }, 500);
          }
          break;
          
        case 'notes':
          // Open notes panel and load the note
          const todoOffcanvas = bootstrap.Offcanvas.getOrCreateInstance('#todoPanel');
          todoOffcanvas.show();
          document.getElementById('notes-tab').click();
          loadNote(result.object);
          break;
          
        case 'tasks':
          // Open tasks panel
          const tasksOffcanvas = bootstrap.Offcanvas.getOrCreateInstance('#todoPanel');
          tasksOffcanvas.show();
          document.getElementById('tasks-tab').click();
          // Highlight the task briefly
          setTimeout(() => {
            const taskEl = document.querySelector(`.list-group-item[data-id="${result.id}"]`);
            if (taskEl) {
              taskEl.style.backgroundColor = 'rgba(var(--bs-primary-rgb), 0.1)';
              setTimeout(() => {
                taskEl.style.backgroundColor = '';
              }, 2000);
            }
          }, 500);
          break;
      }
    }

    // Search event listeners
    globalSearch.addEventListener('input', (e) => {
      const query = e.target.value;
      if (query) {
        searchClear.classList.add('visible');
        performSearch(query);
      } else {
        searchClear.classList.remove('visible');
        searchResults.classList.add('d-none');
      }
    });

    searchClear.addEventListener('click', () => {
      globalSearch.value = '';
      searchClear.classList.remove('visible');
      searchResults.classList.add('d-none');
    });

    // Close results when clicking outside
    document.addEventListener('click', (e) => {
      if (!globalSearch.contains(e.target) && !searchResults.contains(e.target)) {
        searchResults.classList.add('d-none');
      }
    });

    // Results tab filtering
    resultsTabs.forEach(tab => {
      tab.addEventListener('click', () => {
        // Update active tab
        resultsTabs.forEach(t => t.classList.remove('active'));
        tab.classList.add('active');
        
        // Update active search type and refilter results
        activeSearchType = tab.dataset.type;
        performSearch(globalSearch.value);
      });
    });

    /* ========= Rendering ========= */
    const sectionsEl = document.getElementById('sections');
    const menuEl = document.getElementById('sectionMenuList');

    function render(){
      renderMenu();
      renderSections();
      renderTasks();
      renderNotesLibrary();
      updateNoteMeta();
    }

    /* ----- Sections menu with collapse/expand functionality ----- */
    let pendingScrollTargetId = null;
    function scrollToSectionId(id){
      const el = document.getElementById(id);
      if(!el) return;
      requestAnimationFrame(()=> el.scrollIntoView({ behavior:'smooth', block:'start' }));
    }
    const sectionOffcanvasEl = document.getElementById('sectionMenu');
    sectionOffcanvasEl.addEventListener('hidden.bs.offcanvas', ()=>{
      if(pendingScrollTargetId){
        scrollToSectionId(pendingScrollTargetId);
        pendingScrollTargetId = null;
      }
    });

    function renderMenu(){
      menuEl.innerHTML = '';
      sections.forEach(sec=>{
        const li = document.createElement('li');
        li.className = 'list-group-item d-flex flex-column section-sidebar-item';
        li.dataset.sectionId = sec.id;
        
        // Create unique collapse ID for this section's bookmark list
        const collapseId = `sidebar-collapse-${sec.id}`;
        
        li.innerHTML = `
          <!-- Section Header with Toggle on Right -->
          <div class="d-flex align-items-center justify-content-between">
            <div class="d-flex align-items-center gap-2">
              <span class="menu-handle">⋮</span>
              <div class="d-flex flex-column">
                <span class="menu-title fw-semibold">${sec.title}</span>
                ${sec.desc ? `<small class="text-body-secondary">${escapeHtml(sec.desc).slice(0,80)}</small>` : ``}
              </div>
              <span class="badge text-bg-secondary bookmark-count ms-2">${sec.bookmarks.length}</span>
            </div>
            <div class="d-flex align-items-center gap-1">
              <button class="chevron-btn ${sec.sidebarCollapsed ? 'collapsed' : ''}" 
                      data-bs-toggle="collapse" 
                      data-bs-target="#${collapseId}" 
                      aria-expanded="${!sec.sidebarCollapsed}" 
                      aria-controls="${collapseId}"></button>
              <button class="btn btn-outline-secondary btn-sm">Go</button>
            </div>
          </div>
          
          <!-- Collapsible Bookmark List Container -->
          <div class="collapse ${sec.sidebarCollapsed ? '' : 'show'}" id="${collapseId}">
            <div class="mt-2 ps-6 sidebar-bookmark-list">
              <ul class="list-unstyled gap-1">
                ${sec.bookmarks.length > 0 ? 
                  sec.bookmarks.map(bm => `
                    <li class="sidebar-bookmark p-1">
                      <a href="${bm.url}" target="_blank" class="text-sm d-flex align-items-center gap-1 text-decoration-none link-body-emphasis">
                        <img src="${faviconUrl(bm.url)}" class="favicon" alt="${bm.title} favicon">
                        <span>${escapeHtml(bm.title)}</span>
                      </a>
                    </li>
                  `).join('') : 
                  '<li class="text-body-secondary small"><em>No bookmarks yet</em></li>'
                }
              </ul>
            </div>
          </div>
        `;
        
        // Add "Go" button functionality
        li.querySelector('.btn.btn-outline-secondary').onclick = ()=>{
          pendingScrollTargetId = sec.id;
          bootstrap.Offcanvas.getOrCreateInstance('#sectionMenu').hide();
        };
        
        // Save sidebar collapse state when toggled
        const collapseEl = li.querySelector(`#${collapseId}`);
        collapseEl.addEventListener('shown.bs.collapse', () => {
          const section = sections.find(s => s.id === sec.id);
          if (section) {
            section.sidebarCollapsed = false;
            save();
          }
        });
        
        collapseEl.addEventListener('hidden.bs.collapse', () => {
          const section = sections.find(s => s.id === sec.id);
          if (section) {
            section.sidebarCollapsed = true;
            save();
          }
        });

        // Prevent offcanvas from closing when clicking chevron
        const chevronBtn = li.querySelector('.chevron-btn');
        chevronBtn.addEventListener('click', (e) => {
          e.stopPropagation();
          // Manually toggle the collapse without affecting offcanvas
          const isCollapsed = chevronBtn.classList.contains('collapsed');
          chevronBtn.classList.toggle('collapsed', !isCollapsed);
          chevronBtn.setAttribute('aria-expanded', isCollapsed);
          
          const bsCollapse = bootstrap.Collapse.getOrCreateInstance(collapseEl);
          if (isCollapsed) {
            bsCollapse.show();
          } else {
            bsCollapse.hide();
          }
        });
        
        menuEl.appendChild(li);
      });

      // Maintain section reordering functionality
      new Sortable(menuEl, {
        animation: 150, 
        handle: '.menu-handle', 
        draggable: '.list-group-item',
        onEnd(){
          const ids = [...menuEl.querySelectorAll('.list-group-item')].map(li=>li.dataset.sectionId);
          sections.sort((a,b)=> ids.indexOf(a.id) - ids.indexOf(b.id));
          save(); 
          renderSections();
        }
      });

      // Add section button functionality
      document.getElementById('menuAddSectionBtn').onclick = ()=>{
        const name = prompt('New category name?'); 
        if(!name || !name.trim()) return;
        
        // New sections default to expanded in sidebar
        sections.push({ 
          id: uid(), 
          title: name.trim(), 
          desc: "", 
          collapsed: false, 
          sidebarCollapsed: false, // Default to expanded for new sections
          bookmarks: [] 
        });
        
        save(); 
        render();
        
        // Scroll to new section
        const last = sections[sections.length-1];
        scrollToSectionId(last.id);
      };
    }

    /* ----- Sections (collapsible) ----- */
    function renderSections(){
      sectionsEl.innerHTML = '';
      sections.forEach((section)=>{
        const col = document.createElement('div'); col.className = 'col-12';
        const collapseId = `collapse-${section.id}`;
        const card = document.createElement('section');
        card.className = 'card border-secondary section-card';
        card.id = section.id;
        card.innerHTML = `
          <div class="card-header d-flex align-items-center justify-content-between section-header" data-collapse-id="${collapseId}">
            <div class="d-flex align-items-center gap-2 section-header-content">
              <span class="section-handle" title="Drag section to reorder">⋮⋮</span>
              <div class="d-flex flex-column">
                <strong class="section-title">${section.title}</strong>
                ${section.desc ? `<small class="text-body-secondary section-desc">${escapeHtml(section.desc)}</small>` : `<small class="text-body-secondary section-desc d-none"></small>`}
              </div>
              <span class="badge text-bg-secondary bookmark-count ms-2">${section.bookmarks.length}</span>
            </div>
            <div class="d-flex align-items-center gap-1">
              <button class="chevron-btn ${section.collapsed ? 'collapsed' : ''}" data-bs-toggle="collapse" data-bs-target="#${collapseId}" aria-expanded="${!section.collapsed}" aria-controls="${collapseId}"></button>
              <div class="btn-group btn-group-sm">
                <button class="btn btn-outline-secondary btn-sm btn-edit-section">Edit</button>
                <button class="btn btn-outline-danger btn-sm btn-delete-section">Delete</button>
              </div>
            </div>
          </div>
          <div class="collapse ${section.collapsed ? '' : 'show'}" id="${collapseId}">
            <div class="card-body section-drop">
              <div class="row bookmark-grid g-2"></div>
            </div>
          </div>
        `;

        // Enhanced drag handling for entire header
        const header = card.querySelector('.section-header');
        let isDragging = false;
        let startX = 0;
        let startY = 0;
        const dragThreshold = 3; // Very responsive threshold
        let startTimestamp = 0;
        
        // Start drag detection on mousedown anywhere in header
        header.addEventListener('mousedown', (e) => {
          // Skip if clicking on interactive buttons
          if (e.target.closest('.btn')) {
            return;
          }
          
          isDragging = false;
          startX = e.clientX;
          startY = e.clientY;
          startTimestamp = Date.now();
          header.classList.add('dragging-start');
          
          // Add visual feedback
          header.style.cursor = 'grabbing';
        });
        
        // Track mouse movement for drag detection
        document.addEventListener('mousemove', (e) => {
          if (!header.classList.contains('dragging-start')) return;
          
          const deltaX = Math.abs(e.clientX - startX);
          const deltaY = Math.abs(e.clientY - startY);
          const timeElapsed = Date.now() - startTimestamp;
          
          // Start drag if movement exceeds threshold OR we've held the mouse for a bit
          if ((deltaX > dragThreshold || deltaY > dragThreshold) || timeElapsed > 150) {
            isDragging = true;
            header.classList.add('dragging');
            header.classList.remove('dragging-start');
            
            // If not already dragging, simulate a drag start from the handle
            if (window.sectionSortable && !window.sectionSortable.isDragging) {
              const handle = header.querySelector('.section-handle');
              if (handle) {
                const rect = handle.getBoundingClientRect();
                const mouseDownEvent = new MouseEvent('mousedown', {
                  clientX: rect.left + rect.width / 2,
                  clientY: rect.top + rect.height / 2,
                  bubbles: true,
                  cancelable: true
                });
                handle.dispatchEvent(mouseDownEvent);
                
                // Simulate initial movement to ensure drag starts
                const mouseMoveEvent = new MouseEvent('mousemove', {
                  clientX: e.clientX,
                  clientY: e.clientY,
                  bubbles: true,
                  cancelable: true
                });
                document.dispatchEvent(mouseMoveEvent);
              }
            }
          }
        });
        
        // Clean up on mouse release
        document.addEventListener('mouseup', () => {
          if (header.classList.contains('dragging-start') || header.classList.contains('dragging')) {
            header.classList.remove('dragging-start', 'dragging');
            header.style.cursor = '';
            
            // If we were dragging but it didn't complete properly, reset sortable
            if (isDragging && window.sectionSortable && window.sectionSortable.isDragging) {
              window.sectionSortable.option('onEnd')();
            }
          }
        });

        // Toggle collapse on click (if not dragging)
        header.addEventListener('click', (e) => {
          // Skip if clicking on interactive elements or if we're dragging
          if (e.target.closest('.btn') || isDragging) {
            return;
          }
          
          // Toggle collapse state
          const collapseId = header.dataset.collapseId;
          const collapseEl = document.getElementById(collapseId);
          const bsCollapse = bootstrap.Collapse.getOrCreateInstance(collapseEl);
          bsCollapse.toggle();
        });

        const grid = card.querySelector('.bookmark-grid');
        section.bookmarks.forEach((bm)=> grid.appendChild(makeBookmarkTile(bm)));

        // External drop
        const dropZone = card.querySelector('.section-drop');
        dropZone.addEventListener('dragover', (e)=>{ e.preventDefault(); dropZone.classList.add('dragover'); });
        dropZone.addEventListener('dragleave', ()=> dropZone.classList.remove('dragover'));
        dropZone.addEventListener('drop', (e)=>{
          e.preventDefault(); dropZone.classList.remove('dragover');
          let url = e.dataTransfer.getData('text/uri-list') || (e.dataTransfer.getData('text/plain')||'').trim();
          url = coerceHttpUrl(url);
          if(!/^https?:\/\//i.test(url)){ alert('No valid URL detected. Drag from the tab favicon or a hyperlink.'); return; }
          const title = extractTitleFromDrop(e, url);
          const sec = sections.find(s=>s.id===section.id);
          if(!sec.bookmarks.some(b=> b.url.toLowerCase() === url.toLowerCase())){
            const bm = { id: uid(), title, url, desc: "" };
            sec.bookmarks.push(bm); save();
            const tile = makeBookmarkTile(bm);
            grid.appendChild(tile);
            attachTileActions(tile);
            updateCounts(card);
            openEditModalForTile(tile);
          }
        });

        // Edit/Delete section
        card.querySelector('.btn-edit-section').onclick = ()=> openSectionModal(section.id);
        card.querySelector('.btn-delete-section').onclick = ()=>{
          if(confirm(`Delete category "${section.title}" and all its bookmarks?`)){
            sections = sections.filter(s=> s.id !== section.id); save();
            document.querySelector(`.list-group-item[data-section-id="${section.id}"]`)?.remove(); col.remove();
          }
        };

        // Persist collapse
        const collapseEl = card.querySelector(`#${collapseId}`);
        collapseEl.addEventListener('shown.bs.collapse', ()=>{
          const sec = sections.find(s=> s.id === section.id); sec.collapsed = false; save();
          const btn = card.querySelector('.chevron-btn');
          btn.classList.remove('collapsed');
          btn.setAttribute('aria-expanded','true');
        });
        collapseEl.addEventListener('hidden.bs.collapse', ()=>{
          const sec = sections.find(s=> s.id === section.id); sec.collapsed = true; save();
          const btn = card.querySelector('.chevron-btn');
          btn.classList.add('collapsed');
          btn.setAttribute('aria-expanded','false');
        });

        // Sortable bookmarks
        const gridEl = card.querySelector('.bookmark-grid');
        new Sortable(gridEl, {
          group: 'bookmarks',
          animation: 150,
          ghostClass: 'sortable-ghost',
          dragClass: 'sortable-chosen',
          forceFallback: true,
          fallbackOnBody: true,
          fallbackTolerance: 3,
          onAdd(evt){
            const tile = evt.item;
            const bmId = tile.dataset.bmId;
            const fromSecId = tile.dataset.fromSection;
            const toSec = sections.find(s=> s.id === section.id);
            const fromSec = sections.find(s=> s.id === fromSecId);
            const bmIdx = fromSec.bookmarks.findIndex(b=> b.id===bmId);
            const bm = fromSec.bookmarks.splice(bmIdx,1)[0];
            if(toSec.bookmarks.some(b=> b.url.toLowerCase()===bm.url.toLowerCase())){
              fromSec.bookmarks.splice(bmIdx,0,bm); save(); renderSections(); return;
            }
            toSec.bookmarks.splice(evt.newIndex,0,bm); save();
            updateCounts(tile.closest('.section-card'));
            const srcCard = document.getElementById(fromSecId)?.closest('.col-12');
            if(srcCard){ const sc = srcCard.querySelector('.section-card'); if(sc) updateCounts(sc); }
          },
          onStart(evt){ evt.item.dataset.fromSection = section.id; },
          onUpdate(){
            const orderIds = [...gridEl.querySelectorAll('.bookmark-card')].map(t=>t.dataset.bmId);
            const sec = sections.find(s=> s.id===section.id);
            sec.bookmarks.sort((a,b)=> orderIds.indexOf(a.id) - orderIds.indexOf(b.id)); save();
          }
        });

        card.querySelectorAll('.bookmark-card').forEach(attachTileActions);
        col.appendChild(card); sectionsEl.appendChild(col);
      });

      // Section Sorting with full header drag support
      const sectionsContainer = document.getElementById('sections');
      if (sectionsContainer) {
        // Remove any existing sortable instance
        if (window.sectionSortable) {
          window.sectionSortable.destroy();
        }
        
        // Create new sortable instance with enhanced drag settings
        window.sectionSortable = new Sortable(sectionsContainer, {
          animation: 150,
          handle: '.section-header', // Allow dragging by entire header
          draggable: '.col-12',
          ghostClass: 'section-placeholder',
          chosenClass: 'section-dragging',
          forceFallback: true,
          fallbackOnBody: true,
          fallbackTolerance: 3,
          onStart: function() {
            document.body.classList.add('section-drag-active');
            // Add visual feedback when drag starts
            document.querySelectorAll('.section-header').forEach(header => {
              header.classList.add('dragging');
            });
          },
          onEnd: function() {
            // Update section order in data model
            const sectionElements = sectionsContainer.querySelectorAll('.section-card');
            const newOrder = Array.from(sectionElements).map(el => el.id);
            
            // Reorder the sections array based on new positions
            sections.sort((a, b) => {
              return newOrder.indexOf(a.id) - newOrder.indexOf(b.id);
            });
            
            // Save changes and update UI
            save();
            renderMenu();
            document.body.classList.remove('section-drag-active');
            // Remove visual feedback
            document.querySelectorAll('.section-header').forEach(header => {
              header.classList.remove('dragging');
            });
          }
        });
      }
    }

    function makeBookmarkTile(bm){
      const col = document.createElement('div'); col.className = 'col'; col.dataset.bmId = bm.id;
      col.innerHTML = `
        <div class="card bookmark-card border-secondary p-2" data-bm-id="${bm.id}">
          <div class="d-flex align-items-start justify-content-between">
            <div class="flex-grow-1">
              <a class="bookmark-tile text-decoration-none link-body-emphasis" href="${bm.url}" target="_blank">
                <img class="favicon" src="${faviconUrl(bm.url)}" alt="">
                <span class="bookmark-title fw-semibold">${bm.title}</span>
              </a>
              ${bm.desc ? `<div class="bookmark-desc">${escapeHtml(bm.desc)}</div>` : `<div class="bookmark-desc d-none"></div>`}
            </div>
            <div class="btn-group btn-group-sm ms-2">
              <button class="btn btn-outline-secondary btn-sm btn-edit-bookmark">Edit</button>
              <button class="btn btn-outline-danger btn-sm btn-remove-bookmark">✕</button>
            </div>
          </div>
        </div>`;
      col.querySelector('.bookmark-card').dataset.bmId = bm.id;
      return col;
    }
    function attachTileActions(col){
      const editBtn = col.querySelector('.btn-edit-bookmark');
      const delBtn = col.querySelector('.btn-remove-bookmark');
      editBtn.onclick = ()=> openEditModalForTile(col);
      delBtn.onclick = ()=>{
        const secId = col.closest('.section-card').id;
        const sec = sections.find(s=> s.id===secId);
        const bmId = col.dataset.bmId;
        sec.bookmarks = sec.bookmarks.filter(b=> b.id!==bmId);
        save();
        const card = col.closest('.section-card'); col.remove(); updateCounts(card);
      };
    }
    function updateCounts(sectionCard){
      const count = sectionCard.querySelectorAll('.bookmark-card').length;
      sectionCard.querySelector('.bookmark-count').textContent = count;
      
      // Update count in sidebar as well
      const secId = sectionCard.id;
      const sidebarItem = menuEl.querySelector(`.list-group-item[data-section-id="${secId}"]`);
      if (sidebarItem) {
        sidebarItem.querySelector('.bookmark-count').textContent = count;
      }
    }

    /* ========= Global controls ========= */
    document.getElementById('addSectionBtn').onclick = ()=>{
      const name = prompt('New category name?'); if(!name || !name.trim()) return;
      sections.push({ 
        id: uid(), 
        title: name.trim(), 
        desc: "", 
        collapsed: false, 
        sidebarCollapsed: false, // Default to expanded for new sections
        bookmarks: [] 
      });
      save(); render();
      const last = sections[sections.length-1]; scrollToSectionId(last.id);
    };

    // EXPORT (bookmarks + tasks + notes)
    document.getElementById('exportBtn').onclick = (e)=>{
      e.preventDefault();
      const payload = {
        version: 'v15',
        bookmarks: JSON.parse(localStorage.getItem(LS_KEY) || '[]'),
        tasks: JSON.parse(localStorage.getItem(TASKS_KEY) || '[]'),
        notes: JSON.parse(localStorage.getItem(NOTES_KEY) || '[]')
      };
      const dt = new Date();
      const y = dt.getFullYear(); const m = String(dt.getMonth()+1).padStart(2,'0'); const d = String(dt.getDate()).padStart(2,'0');
      const fileName = `bookmark-backup-all-${y}${m}${d}.json`;
      const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = Object.assign(document.createElement('a'), { href: url, download: fileName });
      document.body.appendChild(a); a.click(); a.remove(); URL.revokeObjectURL(url);
    };

    // IMPORT
    const importInput = document.getElementById('importFile');
    document.getElementById('importBtn').onclick = (e)=>{ e.preventDefault(); importInput.click(); };
    importInput.onchange = (ev)=>{
      const file = ev.target.files?.[0]; if (!file) return;
      const reader = new FileReader();
      reader.onload = ()=>{
        try {
          const json = JSON.parse(reader.result);
          const { sectionsOut, tasksOut, notesOut } = parseImportedPayload(json, { allowTasksNotes: true });

          sections = normalize(sectionsOut); save();
          if (typeof tasksOut !== 'undefined') { tasks = tasksOut; saveTasks(); }
          if (typeof notesOut !== 'undefined') { notesArr = notesOut; saveNotes(); }

          render(); ev.target.value = ''; document.body.click(); alert('Import completed ✅');
        } catch (err) { console.error(err); alert('Import failed: ' + (err.message || String(err))); }
      };
      reader.readAsText(file);
    };

    document.getElementById('resetBtn').onclick = (e)=>{
      e.preventDefault();
      if(confirm('Clear all categories and bookmarks?')){ sections = []; save(); render(); }
    };

    /* ========= Edit bookmark modal ========= */
    let currentTile = null;
    const editModal = new bootstrap.Modal(document.getElementById('editModal'));
    const editTitle = document.getElementById('editTitle');
    const editUrl = document.getElementById('editUrl');
    const editDesc = document.getElementById('editDesc');
    const editForm = document.getElementById('editForm');
    const deleteBookmarkBtn = document.getElementById('deleteBookmarkBtn');

    function openEditModalForTile(tile){
      currentTile = tile;
      const link = tile.querySelector('.bookmark-tile');
      editTitle.value = tile.querySelector('.bookmark-title').textContent.trim();
      editUrl.value = link.getAttribute('href');
      editDesc.value = tile.querySelector('.bookmark-desc').classList.contains('d-none') ? "" : tile.querySelector('.bookmark-desc').textContent.trim();
      editModal.show();
    }
    editForm.addEventListener('submit', (e)=>{
      e.preventDefault(); if(!currentTile) return;
      const t = editTitle.value.trim();
      let u = coerceHttpUrl(editUrl.value.trim());
      try{ new URL(u); }catch{ return alert('Please enter a valid URL (e.g., https://example.com).'); }
      const d = editDesc.value.trim();

      const secId = currentTile.closest('.section-card').id;
      const sec = sections.find(s=> s.id===secId);
      const bmId = currentTile.dataset.bmId;
      const bm = sec.bookmarks.find(b=> b.id===bmId);

      bm.title = t; bm.url = u; bm.desc = d; save();

      currentTile.querySelector('.bookmark-title').textContent = t;
      currentTile.querySelector('.bookmark-tile').setAttribute('href', u);
      currentTile.querySelector('.favicon').src = faviconUrl(u);
      const descEl = currentTile.querySelector('.bookmark-desc');
      if(d){ descEl.textContent = d; descEl.classList.remove('d-none'); } else { descEl.textContent=""; descEl.classList.add('d-none'); }
      editModal.hide();
    });
    deleteBookmarkBtn.onclick = ()=>{
      if(!currentTile) return;
      const secId = currentTile.closest('.section-card').id;
      const sec = sections.find(s=> s.id===secId);
      const bmId = currentTile.dataset.bmId;
      sec.bookmarks = sec.bookmarks.filter(b=> b.id!==bmId); save();
      const card = currentTile.closest('.section-card');
      currentTile.remove(); updateCounts(card); editModal.hide();
    };

    /* ========= Section modal ========= */
    let currentSectionId = null;
    const sectionModal = new bootstrap.Modal(document.getElementById('sectionModal'));
    const sectionTitle = document.getElementById('sectionTitle');
    const sectionDesc = document.getElementById('sectionDesc');
    const sectionForm = document.getElementById('sectionForm');
    const deleteSectionBtn = document.getElementById('deleteSectionBtn');

    function openSectionModal(secId){
      currentSectionId = secId;
      const sec = sections.find(s=> s.id===secId);
      sectionTitle.value = sec.title;
      sectionDesc.value = sec.desc || "";
      sectionModal.show();
    }
    sectionForm.addEventListener('submit', (e)=>{
      e.preventDefault(); if(!currentSectionId) return;
      const t = sectionTitle.value.trim(); const d = sectionDesc.value.trim();
      const sec = sections.find(s=> s.id===currentSectionId);
      sec.title = t; sec.desc = d; save();

      const card = document.getElementById(currentSectionId);
      card.querySelector('.section-title').textContent = t;
      const descEl = card.querySelector('.section-desc');
      if(d){ descEl.textContent = d; descEl.classList.remove('d-none'); } else { descEl.textContent=""; descEl.classList.add('d-none'); }

      const item = menuEl.querySelector(`.list-group-item[data-section-id="${currentSectionId}"]`);
      if(item){
        item.querySelector('.menu-title').textContent = t;
        const small = item.querySelector('small');
        if(d){ if(small){ small.textContent = d.slice(0,80); } else {
          const sEl = document.createElement('small'); sEl.className = 'text-body-secondary'; sEl.textContent = d.slice(0,80);
          item.querySelector('.d-flex.flex-column').appendChild(sEl);
        }} else if(small){ small.remove(); }
      }
      sectionModal.hide();
    });
    deleteSectionBtn.onclick = ()=>{
      if(!currentSectionId) return;
      const sec = sections.find(s=> s.id===currentSectionId);
      if(confirm(`Delete category "${sec.title}" and all its bookmarks?`)){
        sections = sections.filter(s=> s.id!==currentSectionId); save();
        document.getElementById(currentSectionId)?.closest('.col-12')?.remove();
        menuEl.querySelector(`.list-group-item[data-section-id="${currentSectionId}"]`)?.remove();
        sectionModal.hide();
      }
    };

    /* ========= TASKS ========= */
    const taskInput = document.getElementById('taskInput');
    const taskAddBtn = document.getElementById('taskAddBtn');
    const taskList = document.getElementById('taskList');
    const taskSummary = document.getElementById('taskSummary');
    function renderTasks(){
      if(!taskList) return;
      taskList.innerHTML = '';
      tasks.forEach(t=>{
        const li = document.createElement('li');
        li.className = 'list-group-item d-flex align-items-center justify-content-between';
        li.dataset.id = t.id;
        li.innerHTML = `
          <div class="form-check flex-grow-1">
            <input class="form-check-input" type="checkbox" id="chk_${t.id}" ${t.done?'checked':''}>
            <label class="form-check-label ${t.done?'text-decoration-line-through text-body-secondary':''}" for="chk_${t.id}">${escapeHtml(t.text)}</label>
          </div>
          <button class="btn btn-outline-danger btn-sm">✕</button>
        `;
        li.querySelector('input').onchange = ()=>{ t.done = !t.done; saveTasks(); renderTasks(); };
        li.querySelector('button').onclick = ()=>{ tasks = tasks.filter(x=> x.id !== t.id); saveTasks(); renderTasks(); };
        taskList.appendChild(li);
      });
      const total = tasks.length, done = tasks.filter(t=>t.done).length;
      if(taskSummary) taskSummary.textContent = total ? `${done}/${total} done` : 'No tasks';
    }
    taskAddBtn?.addEventListener('click', ()=>{
      const text = taskInput.value.trim(); if(!text) return;
      tasks.push({ id: uid(), text, done: false }); taskInput.value = ''; saveTasks(); renderTasks();
    });
    taskInput?.addEventListener('keydown', (e)=>{ if(e.key === 'Enter'){ e.preventDefault(); taskAddBtn.click(); }});

    /* ========= NOTES ========= */
    const noteNewBtn = document.getElementById('noteNewBtn');
    const noteSaveBtn = document.getElementById('noteSaveBtn');
    const noteDeleteBtn = document.getElementById('noteDeleteBtn');
    const notePinBtn = document.getElementById('notePinBtn');
    const noteTitle = document.getElementById('noteTitle');
    const noteEditor = document.getElementById('noteEditor');
    const noteEditorPaper = document.getElementById('noteEditorPaper');
    const noteMeta = document.getElementById('noteMeta');
    const notesList = document.getElementById('notesList');
    const swatches = [...document.querySelectorAll('.swatch')];
    const noteSearch = document.getElementById('noteSearch');
    const noteSearchClear = document.getElementById('noteSearchClear');
    const reorderHint = document.getElementById('reorderHint');

    let currentNoteId = null;
    let currentColor = swatches[0].dataset.color;
    let notesSortable = null;

    function setPaperColor(color){
      currentColor = color;
      noteEditorPaper.style.background = color;
      swatches.forEach(s=> s.classList.toggle('active', s.dataset.color===color));
    }
    swatches.forEach(s=> s.addEventListener('click', ()=> setPaperColor(s.dataset.color)));

    function clearEditor(){
      currentNoteId = null;
      noteTitle.value = '';
      noteEditor.innerHTML = '';
      setPaperColor(swatches[0].dataset.color);
      updateNoteMeta();
      noteDeleteBtn.classList.add('d-none');
      refreshEditorPinButton(false);
    }
    function loadNote(note){
      currentNoteId = note.id;
      noteTitle.value = note.title || '';
      noteEditor.innerHTML = note.html || '';
      setPaperColor(note.color || swatches[0].dataset.color);
      updateNoteMeta(note.savedAt);
      noteDeleteBtn.classList.remove('d-none');
      refreshEditorPinButton(!!note.pinned);
    }
    function updateNoteMeta(savedAt){
      if(savedAt){ noteMeta.textContent = `Saved ${savedAt}`; }
      else if(currentNoteId){ noteMeta.textContent = `Editing…`; }
      else { noteMeta.textContent = 'Unsaved'; }
    }

    // formatting
    function surroundSelection(tagName){
      const sel = window.getSelection();
      if(!sel || sel.rangeCount===0) return;
      const range = sel.getRangeAt(0);
      if(!noteEditor.contains(range.commonAncestorContainer)) return;
      const el = document.createElement(tagName);
      range.surroundContents(el);
      sel.removeAllRanges(); sel.addRange(range);
    }
    document.getElementById('btnBold').onclick = ()=> surroundSelection('strong');
    document.getElementById('btnItalic').onclick = ()=> surroundSelection('em');
    document.getElementById('btnMark').onclick = ()=> surroundSelection('mark');

    noteNewBtn.addEventListener('click', clearEditor);

    function refreshEditorPinButton(isPinned){
      notePinBtn.classList.toggle('d-none', !currentNoteId); // only for existing saved notes
      notePinBtn.setAttribute('aria-pressed', isPinned ? 'true' : 'false');
    }
    notePinBtn.addEventListener('click', ()=>{
      if(!currentNoteId) return;
      const note = notesArr.find(n=> n.id === currentNoteId);
      if(!note) return;
      note.pinned = !note.pinned;
      saveNotes();
      refreshEditorPinButton(note.pinned);
      renderNotesLibrary();
    });

    noteSaveBtn.addEventListener('click', saveCurrentNote);

    function saveCurrentNote(){
      const title = noteTitle.value.trim() || 'Untitled';
      const html = noteEditor.innerHTML.trim();
      const color = currentColor;
      const savedAt = nowSingapore();

      const existing = currentNoteId ? notesArr.find(n=> n.id === currentNoteId) : null;
      const pinned = existing ? !!existing.pinned : false;

      const noteObj = { id: currentNoteId || uid(), title, html, color, savedAt, pinned };

      if(existing){
        Object.assign(existing, noteObj);
      }else{
        notesArr.unshift(noteObj); // newest first
      }
      saveNotes();
      loadNote(noteObj);
      renderNotesLibrary();
    }

    noteDeleteBtn.addEventListener('click', ()=>{
      if(!currentNoteId) return;
      if(confirm('Delete this note?')){
        notesArr = notesArr.filter(n=> n.id !== currentNoteId); saveNotes();
        clearEditor(); renderNotesLibrary();
      }
    });

    function filterNotes(query){
      if(!query) return notesArr;
      const q = query.toLowerCase();
      return notesArr.filter(n=>{
        const title = (n.title||'').toLowerCase();
        const text = htmlToText(n.html||'').toLowerCase();
        return title.includes(q) || text.includes(q);
      });
    }

    function renderNotesLibrary(){
      const q = noteSearch.value.trim();
      const filtered = filterNotes(q);

      // Stable order map from current saved array
      const indexMap = new Map(notesArr.map((n,i)=>[n.id, i]));
      // Pinned first, then by saved order
      filtered.sort((a,b)=>{
        const ap = a.pinned ? 1 : 0, bp = b.pinned ? 1 : 0;
        if (ap !== bp) return bp - ap;
        return (indexMap.get(a.id) ?? 0) - (indexMap.get(b.id) ?? 0);
      });

      notesList.innerHTML = '';
      if(filtered.length===0){
        notesList.innerHTML = `<div class="text-body-secondary small">No ${q ? 'matching ' : ''}notes.</div>`;
        destroyNotesSortable();
        reorderHint.textContent = q ? 'Reordering is disabled while searching.' : 'Tip: drag notes to reorder. Pinned stay on top.';
        return;
      }

      filtered.forEach(n=>{
        const card = document.createElement('div');
        card.className = 'note-card';
        card.style.background = n.color || '#fff8b3';
        card.dataset.id = n.id;
        card.dataset.pinned = n.pinned ? '1' : '0';
        card.innerHTML = `
          <span class="handle">⋮</span>
          <button class="btn btn-outline-warning btn-sm btn-pin pin" aria-pressed="${n.pinned ? 'true':'false'}" title="Pin / Unpin">
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path class="star" d="M12 17.27 18.18 21l-1.64-7.03L22 9.24l-7.19-.62L12 2 9.19 8.62 2 9.24l5.46 4.73L5.82 21z"/>
            </svg>
          </button>
          <button class="btn btn-outline-danger btn-sm delete">✕</button>
          <div class="fw-semibold mb-1">${escapeHtml(n.title||'Untitled')}</div>
          <div class="small text-body-secondary mb-1">${n.savedAt ? escapeHtml(n.savedAt) : ''}</div>
          <div class="note-preview small">${escapeHtml(htmlToText(n.html)).slice(0,120)}</div>
        `;
        card.querySelector('.delete').onclick = (e)=>{
          e.stopPropagation();
          if(confirm('Delete this note?')){
            notesArr = notesArr.filter(x=> x.id !== n.id); saveNotes(); renderNotesLibrary();
            if(currentNoteId === n.id) clearEditor();
          }
        };
        card.querySelector('.pin').onclick = (e)=>{
          e.stopPropagation();
          const note = notesArr.find(x=> x.id === n.id);
          if(!note) return;
          note.pinned = !note.pinned;
          saveNotes();
          if(currentNoteId === n.id) refreshEditorPinButton(note.pinned);
          renderNotesLibrary();
        };
        card.onclick = (e)=>{
          if(e.target.closest('.delete') || e.target.closest('.handle') || e.target.closest('.pin')) return;
          loadNote(n);
        };
        notesList.appendChild(card);
      });

      if(q){
        destroyNotesSortable();
        reorderHint.textContent = 'Reordering is disabled while searching.';
      }else{
        ensureNotesSortable();
        reorderHint.textContent = 'Tip: drag notes to reorder. Pinned stay on top.';
      }

      // Prevent text selection kickoff when starting on handle
      notesList.addEventListener('mousedown', (e)=>{
        if(e.target.closest('.handle')) e.preventDefault();
      }, { once: true });
    }

    function ensureNotesSortable(){
      if(notesSortable) return;
      notesSortable = new Sortable(notesList, {
        animation: 150,
        handle: '.handle',
        draggable: '.note-card',
        forceFallback: true,
        fallbackOnBody: true,
        fallbackTolerance: 3,
        swapThreshold: 0.65,
        onStart(){
          document.getElementById('todoPanel').classList.add('drag-active');
        },
        onMove(evt){
          // Robust group guard: compute boundary between pinned/unpinned by DOM
          const list = evt.to;
          const cards = [...list.querySelectorAll('.note-card')];
          const draggedPinned = evt.dragged?.dataset?.pinned ?? '0';

          let targetIdx;
          if (evt.related) {
            const relIdx = cards.indexOf(evt.related);
            targetIdx = relIdx + (evt.willInsertAfter ? 1 : 0);
          } else {
            targetIdx = cards.length;
          }

          const boundary = cards.findIndex(c => c.dataset.pinned === '0'); // first unpinned
          const pinnedZoneEnd = (boundary === -1) ? cards.length : boundary; // [0, pinnedZoneEnd) are pinned
          const targetPinned = (targetIdx < pinnedZoneEnd) ? '1' : '0';

          return draggedPinned === targetPinned; // block crossing groups
        },
        onEnd(){
          const domIds = [...notesList.querySelectorAll('.note-card')].map(c=>c.dataset.id);
          const pinned = [], unpinned = [];
          domIds.forEach(id=>{
            const note = notesArr.find(n=> n.id === id);
            if(!note) return;
            (note.pinned ? pinned : unpinned).push(note);
          });
          notesArr = [...pinned, ...unpinned];
          saveNotes();
          document.getElementById('todoPanel').classList.remove('drag-active');
        }
      });
    }
    function destroyNotesSortable(){
      if(notesSortable){ notesSortable.destroy(); notesSortable = null; }
    }

    noteSearch.addEventListener('input', ()=> renderNotesLibrary());
    noteSearchClear.addEventListener('click', ()=>{ noteSearch.value=''; renderNotesLibrary(); });

    /* ========= Keyboard Shortcuts ========= */
    function isNotesPaneActive(){
      const oc = document.getElementById('todoPanel');
      const notesTab = document.getElementById('notesPane');
      return oc.classList.contains('show') && notesTab.classList.contains('active');
    }

    document.addEventListener('keydown', (e)=>{
      const k = e.key.toLowerCase();

      // Save: Ctrl/Cmd + S
      if ((e.ctrlKey || e.metaKey) && k === 's') {
        if (isNotesPaneActive()) {
          e.preventDefault();
          saveCurrentNote();
        }
      }

      // New note: Ctrl/Cmd + Shift + N (fallback Alt+N)
      if ( ((e.ctrlKey || e.metaKey) && e.shiftKey && k === 'n') || (e.altKey && k === 'n') ) {
        if (isNotesPaneActive()) {
          e.preventDefault();
          clearEditor();
          noteTitle.focus();
        }
      }

      // Focus search: Ctrl/Cmd + F
      if ((e.ctrlKey || e.metaKey) && k === 'f') {
        e.preventDefault();
        globalSearch.focus();
      }
    });

    /* ========= Import parser ========= */
    function parseImportedPayload(json, { allowTasksNotes = true } = {}){
      let payload;
      if (Array.isArray(json)) payload = { bookmarks: json };
      else if (json && typeof json === 'object') payload = json;
      else throw new Error('Unsupported file format.');

      const inSections = Array.isArray(payload.bookmarks) ? payload.bookmarks : [];
      const sectionsOut = inSections.map((sec) => {
        const id = sec.id || uid();
        const title = (sec.title || 'Untitled').toString();
        const desc = (sec.desc || '').toString();
        const collapsed = !!sec.collapsed;
        // Set sidebar collapse state with smart defaults for imported sections
        const sidebarCollapsed = typeof sec.sidebarCollapsed === 'boolean' 
          ? sec.sidebarCollapsed 
          : (sec.bookmarks?.length || 0) > 5;

        const seen = new Set();
        const bookmarks = (sec.bookmarks || []).reduce((arr, b) => {
          const url = coerceHttpUrl((b.url || '').toString().trim());
          if (!/^https?:\/\//i.test(url)) return arr;
          const key = url.toLowerCase();
          if (seen.has(key)) return arr;
          seen.add(key);
          arr.push({
            id: b.id || uid(),
            title: (b.title || '').toString().trim() || (new URL(url).hostname),
            url,
            desc: (b.desc || '').toString()
          });
          return arr;
        }, []);

        return { id, title, desc, collapsed, sidebarCollapsed, bookmarks };
      });

      const result = { sectionsOut };

      if (allowTasksNotes){
        if (Array.isArray(payload.tasks)) {
          result.tasksOut = payload.tasks.map(t => ({ id: t.id || uid(), text: (t.text || '').toString(), done: !!t.done }));
        }
        if (typeof payload.notes === 'string') {
          result.notesOut = [{
            id: uid(), title: "Imported note",
            html: escapeHtml(payload.notes).replace(/\n/g,'<br>'),
            color: "#fff8b3", savedAt: nowSingapore(), pinned: false
          }];
        } else if (Array.isArray(payload.notes)) {
          result.notesOut = payload.notes.map(n => ({
            id: n.id || uid(),
            title: (n.title || 'Untitled').toString(),
            html: (n.html || '').toString(),
            color: (n.color || '#fff8b3').toString(),
            savedAt: (n.savedAt || nowSingapore()).toString(),
            pinned: !!n.pinned
          }));
        }
      }
      return result;
    }

    /* ========= Init ========= */
    render();
    // default swatch active
    document.querySelectorAll('.swatch')[0]?.classList.add('active');
    
    // Create initial backup and set up auto-backup system
    createBackup();
    checkBackupOnStartup();

    // Utility — extract title from a dragged link/tab
    function extractTitleFromDrop(e,url){
      const html=e.dataTransfer.getData("text/html");
      if(html){
        const m=html.match(/<a[^>]*>(.*?)<\/a>/i);
        if(m && m[1]){ const tmp=document.createElement("div"); tmp.innerHTML=m[1]; const t=tmp.textContent.trim(); if(t) return t; }
        const txt=html.replace(/<[^>]+>/g," ").replace(/\s+/g," ").trim();
        if(txt && !/^https?:\/\//i.test(txt)) return txt.slice(0,120);
      }
      const plain=e.dataTransfer.getData("text/plain");
      if(plain && !/^https?:\/\//i.test(plain.trim())) return plain.trim().slice(0,120);
      return domainFromUrl(url);
    }

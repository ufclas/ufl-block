
  /*
   * PART 1: Start only after the complete content sequence exists.
   *
   * If the browser is still parsing the page, wait for DOMContentLoaded.
   * Otherwise the script was loaded late enough that it can start immediately.
   */


  
(function (){ 
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', startTabBlocks);
  } else {
    startTabBlocks();
  }

  function startTabBlocks() {
    const page = document.documentElement;

    /*
     * The script is stored in the Tab Block content layout, so several copies
     * can appear on one page. This data attribute is a shared page-level flag.
     * The first copy processes every block; subsequent copies stop here.
     */
    if (page.dataset.ufTabBlocksInitialized === 'true') {
      return;
    }
    page.dataset.ufTabBlocksInitialized = 'true';
    const blocks = document.querySelectorAll(
      '.tab-block[data-tab-block]'
    );

    /* `index + 1` gives the first block the human-readable number 1, not 0. */
    blocks.forEach(function (block, index) {
      setupTabBlock(block, index + 1);
    });
  }

  /*
   * PART 2: Assemble one controller from the records beneath it.
   *
   * This function locates the controller's 2 destinations, moves its
   * related CMS records into place, creates one live region for the block, and
   * then hands every claimed Item to setupTabItem().
   */
  function setupTabBlock(block, blockNumber) {

    const itemsArea = block.querySelector('.tab-items');
    const desktopButtonArea = block.querySelector(
      '.desktop-tab-list'
    );

    // Both Item destinations are required.
    if (!itemsArea || !desktopButtonArea) {
      return;
    }

    /*
     * These predictable IDs are safe because the run-once guard initializes
     * the page only once and blockNumber is different for every controller.
     */
    block.id = 'uf-tab-block-' + blockNumber;
    itemsArea.id = block.id + '-items';
    moveFollowingItems(block, itemsArea);
    const liveRegion = createLiveRegion(block);

    /*
     * `:scope > .tab-item` means "a .tab-item that is a direct child of this
     * particular itemsArea." The direct-child rule avoids finding accidental
     * nested matches inside an Item's rich-text content.
     */
    const items = itemsArea.querySelectorAll(':scope > .tab-item');

    items.forEach(function (item, index) {
      const itemNumber = index + 1;
      const shouldStartOpen = index === 0;

      setupTabItem(
        item,
        itemNumber,
        shouldStartOpen,
        block,
        itemsArea,
        desktopButtonArea,
        liveRegion
      );
    });

    addDesktopKeyboardControls(desktopButtonArea);
  }

  /*
   * CONTENT-OWNERSHIP RULE
   * ----------------------
   * A controller owns consecutive `.tab-item` records
   * immediately beneath it. Another controller or any unrelated content ends
   * that group. This makes the editor's content order act as the relationship
   * between a Tab Block and its Items; no navigation object is needed.
   */
  /*
   * Move consecutive Tab Block Items below this controller
   * into the controller's Item area.
   */
  function moveFollowingItems(block, itemsArea) {
    let currentItem = block.nextElementSibling;
    while (
      currentItem &&
      currentItem.matches('.tab-item')
    ) {
      const nextItem = currentItem.nextElementSibling;

      // Move the Item into its Tab Block.
      itemsArea.appendChild(currentItem);

      // It is now assembled and safe to display. 
      //currentItem.hidden = false;
      currentItem = nextItem;
    }
  }

  /*
   * SCREEN-READER STRATEGY
   * ----------------------
   * Changing text inside an aria-live region asks a screen reader to announce
   * that text. `visually-hidden` keeps the region off screen without removing
   * it from the accessibility tree. One region per block prevents blocks from
   * sharing visible state or announcement timers.
   */
  function createLiveRegion(block) {
    const liveRegion = document.createElement('div');
    liveRegion.className ='visually-hidden tab-block-live-region';
    liveRegion.setAttribute('role', 'status');
    liveRegion.setAttribute('aria-live', 'polite');
    liveRegion.setAttribute('aria-atomic', 'true');
    block.appendChild(liveRegion);
    return liveRegion;
  }

  /*
   * PART 3: Turn one CMS Item into one logical tab.
   *
   * The original Item already contains a mobile accordion button and panel.
   * We connect them with generated IDs, clone the button into the desktop list,
   * and place all four related references in a plain object named `tab`.
   * Passing that object makes later functions explicit about what they use.
   */
  function setupTabItem(
    item,
    itemNumber,
    shouldStartOpen,
    block,
    itemsArea,
    desktopButtonArea,
    liveRegion
  ) {

    const mobileButton = item.querySelector('.tab-link');
    const panel = item.querySelector('.accordion-collapse');

    if (!mobileButton || !panel) {
      return;
    }

    const panelId = block.id + '-panel-' + itemNumber;
    const mobileButtonId = block.id + '-accordion-button-' + itemNumber;
    const desktopButtonId = block.id + '-desktop-button-' + itemNumber;

    /*
     * data-bs-target is Bootstrap's connection from a control to a panel.
     * aria-controls describes the same connection to assistive technology.
     */
    mobileButton.id = mobileButtonId;
    mobileButton.setAttribute(
      'data-bs-target',
      '#' + panelId
    );
    mobileButton.setAttribute('aria-controls', panelId);

    /*
     * data-bs-parent limits the accordion behavior to this block's Items.
     * Opening an Item can close the old Item in the same block without touching
     * an open Item in another Tab Block. aria-labelledby names the panel using
     * the original mobile button's ID.
     */
    panel.id = panelId;
    panel.setAttribute(
      'data-bs-parent',
      '#' + itemsArea.id
    );
    panel.setAttribute('aria-labelledby', mobileButtonId);

    /*
     * cloneNode(true) copies the entire button, including its title and nested
     * visually-hidden text. It does not copy event listeners. That is useful
     * here because we attach the intended behavior after making the clone.
     */
    const desktopButton = mobileButton.cloneNode(true);
    desktopButton.id = desktopButtonId;
    desktopButton.classList.add('desktop-tab-link');
    desktopButton.setAttribute('role', 'tab');
    desktopButton.setAttribute('aria-controls', panelId);
    // desktopButtonArea.appendChild(desktopButton);

    /*
     * From this point forward, other functions do not need seven separate
     * arguments. This object represents one logical Item and its two controls.
     */
    const tab = {
      mobileButton: mobileButton,
      desktopButton: desktopButton,
      panel: panel,
      liveRegion: liveRegion
    };

    /* The first Item starts open; the remaining Items start closed. */
    panel.classList.toggle('show', shouldStartOpen);
    updateTabState(tab, shouldStartOpen);
    
    addKeepOpenBehavior(tab);
    addBootstrapEvents(tab);
  }

  /*
   * STATE-SYNCHRONIZATION STRATEGY
   * ------------------------------
   * There are two controls for one panel, so neither button should update
   * itself independently. Every visual or ARIA change comes through this one
   * function, ensuring the mobile and desktop representations agree.
   */
  function updateTabState(tab, isOpen) {
    tab.mobileButton.classList.toggle(
      'collapsed',
      !isOpen
    );
    tab.desktopButton.classList.toggle(
      'collapsed',
      !isOpen
    );

    tab.mobileButton.setAttribute(
      'aria-expanded',
      isOpen ? 'true' : 'false'
    );
    tab.desktopButton.setAttribute(
      'aria-expanded',
      isOpen ? 'true' : 'false'
    );
    tab.desktopButton.setAttribute(
      'aria-selected',
      isOpen ? 'true' : 'false'
    );
  }

  /*
   * Check both the visible Bootstrap class and ARIA state. During an animation,
   * one may update slightly before the other, so using either true state makes
   * the reactivation check more dependable.
   */
  function tabIsOpen(tab) {
    return (
      tab.panel.classList.contains('show') ||
      tab.mobileButton.getAttribute('aria-expanded') ===
        'true' ||
      tab.desktopButton.getAttribute('aria-expanded') ===
        'true'
    );
  }

  /*
   * REACTIVATION STRATEGY
   * ---------------------
   * Bootstrap Collapse normally toggles: using an open control closes it. A
   * tab interface should keep its selected panel open. Closed Items are allowed
   * to reach Bootstrap normally; activation of an already-open Item is stopped
   * and used only to repeat the screen-reader announcement.
   */
  function addKeepOpenBehavior(tab) {
    function handleActivation(event) {
      const enterWasPressed =
        event.type === 'keydown' &&
        event.key === 'Enter';
      const buttonWasClicked = event.type === 'click';

      if (!enterWasPressed && !buttonWasClicked) {
        return;
      }

      if (!tabIsOpen(tab)) {
        return;
      }

      /*
       * preventDefault cancels native activation. stopPropagation prevents the
       * event from reaching Bootstrap's delegated ancestor listener, and
       * stopImmediatePropagation prevents later listeners on the same target.
       */
      event.preventDefault();
      event.stopPropagation();
      event.stopImmediatePropagation();

      updateTabState(tab, true);
      announceTabContent(tab);
    }

    /*
     * The final `true` selects capture mode. It makes our handler run on the
     * event's way toward the button, before Bootstrap handles the same action.
     * Enter is caught at keydown before the browser generates a synthetic click;
     * click also covers pointer activation and the click generated by Space.
     */
    tab.mobileButton.addEventListener(
      'keydown',
      handleActivation,
      true
    );
    tab.desktopButton.addEventListener(
      'keydown',
      handleActivation,
      true
    );
    tab.mobileButton.addEventListener(
      'click',
      handleActivation,
      true
    );
    tab.desktopButton.addEventListener(
      'click',
      handleActivation,
      true
    );
  }

  /*
   * BOOTSTRAP COORDINATION STRATEGY
   * -------------------------------
   * Bootstrap performs its Collapse animation and reports lifecycle events.
   * `show` happens before opening, `shown` after opening, and `hide` before the
   * old panel closes. We use those moments to synchronize both buttons and wait
   * until visible content is ready before announcing it.
   */
  function addBootstrapEvents(tab) {
    tab.panel.addEventListener(
      'show.bs.collapse',
      function () {
        updateTabState(tab, true);
      }
    );

    tab.panel.addEventListener(
      'shown.bs.collapse',
      function () {
        announceTabContent(tab);
      }
    );

    tab.panel.addEventListener(
      'hide.bs.collapse',
      function () {
        updateTabState(tab, false);
      }
    );

  }

  /*
   * ANNOUNCEMENT STRATEGY
   * ---------------------
   * Copy plain text from the panel body into the block's live region. Clearing
   * and refilling the region makes the same content announce again when an open
   * control is reactivated. The small delay lets accessibility APIs register
   * the empty state before the text returns.
   */
  function announceTabContent(tab) {
    const body =
      tab.panel.querySelector('.accordion-body') ||
      tab.panel;

    /* Replace line breaks and repeated whitespace with one normal space. */
    const text = body.textContent
      .replace(/\s+/g, ' ')
      .trim();

    /*
     * The timer ID is stored directly on this block's live-region element. It
     * lets a quick second selection cancel a still-pending first announcement.
     */
    window.clearTimeout(
      tab.liveRegion.announcementTimer
    );
    tab.liveRegion.textContent = '';

    if (!text) {
      return;
    }

    tab.liveRegion.announcementTimer =
      window.setTimeout(function () {
        tab.liveRegion.textContent = text;
      }, 50);
  }

  /*
   * DESKTOP KEYBOARD STRATEGY
   * -------------------------
   * One listener on the containing list handles all desktop buttons. Arrow keys
   * wrap through the list; Home and End jump to its boundaries. After choosing
   * a destination, the script moves focus and calls click(), reusing the normal
   * Bootstrap activation and screen-reader announcement path.
   */
  function addDesktopKeyboardControls(desktopButtonArea) {
    desktopButtonArea.addEventListener(
      'keydown',
      function (event) {
        const buttons = Array.from(
          desktopButtonArea.querySelectorAll(
            '.desktop-tab-link'
          )
        );

        /* closest() is safe even if a nested span becomes the event target. */
        const currentButton = event.target.closest(
          '.desktop-tab-link'
        );
        const currentIndex =
          buttons.indexOf(currentButton);

        if (currentIndex === -1) {
          return;
        }

        let nextIndex;

        if (
          event.key === 'ArrowDown' ||
          event.key === 'ArrowRight'
        ) {
          /* `% buttons.length` wraps the last index back to zero. */
          nextIndex =
            (currentIndex + 1) % buttons.length;
        } else if (
          event.key === 'ArrowUp' ||
          event.key === 'ArrowLeft'
        ) {
          /* Adding length prevents a negative index before wrapping. */
          nextIndex =
            (currentIndex - 1 + buttons.length) %
            buttons.length;
        } else if (event.key === 'Home') {
          nextIndex = 0;
        } else if (event.key === 'End') {
          nextIndex = buttons.length - 1;
        } else {
          return;
        }

        // Do not let an arrow key scroll the page after using it for navigation.
        event.preventDefault();

        buttons[nextIndex].focus();
        buttons[nextIndex].click();
      }
    );
  }

})();

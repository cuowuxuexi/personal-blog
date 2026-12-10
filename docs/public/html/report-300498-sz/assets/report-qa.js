(function () {
  var cards = document.querySelectorAll('details.qa-card');
  var subs = document.querySelectorAll('.rail-sub');
  var sections = document.querySelectorAll('main section[id]');
  var select = document.querySelector('.rail-select');

  function cardOf(el) {
    while (el && !(el.classList && el.classList.contains('qa-card'))) el = el.parentElement;
    return el;
  }

  function markActive(id) {
    for (var i = 0; i < subs.length; i++) {
      subs[i].classList.toggle('active', subs[i].getAttribute('href') === '#' + id);
    }
  }

  // 目标是卡片、或落在收起的卡片里：展开该卡并平滑滚过去
  function reveal(id) {
    var target = id ? document.getElementById(id) : null;
    var card = cardOf(target);
    if (!card || (target !== card && card.open)) return;
    card.open = true;
    markActive(card.id);
    target.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  function fromHash() {
    if (location.hash.length > 1) reveal(decodeURIComponent(location.hash.slice(1)));
  }

  for (var i = 0; i < subs.length; i++) {
    subs[i].addEventListener('click', function () {
      var card = document.getElementById(this.getAttribute('href').slice(1));
      if (card) {
        card.open = true;
        markActive(card.id);
      }
    });
  }

  if (select) {
    select.addEventListener('change', function () {
      reveal(this.value.slice(1));
    });
  }

  var buttons = document.querySelectorAll('.qa-toolbar button[data-qa]');
  for (var b = 0; b < buttons.length; b++) {
    buttons[b].addEventListener('click', function () {
      var open = this.getAttribute('data-qa') === 'open-all';
      for (var c = 0; c < cards.length; c++) cards[c].open = open;
    });
  }

  // 当前单题高亮：与 report.js 同一观察带；本观察器后建，同一帧里在 report.js 之后执行
  function syncActive() {
    var top = window.innerHeight * 0.18;
    var bottom = window.innerHeight * 0.35;
    for (var c = 0; c < cards.length; c++) {
      var r = cards[c].getBoundingClientRect();
      if (r.top < bottom && r.bottom > top) {
        markActive(cards[c].id);
        return;
      }
    }
    markActive('');
  }

  if ('IntersectionObserver' in window) {
    var observer = new IntersectionObserver(syncActive, { rootMargin: '-18% 0px -65% 0px', threshold: 0 });
    for (var s = 0; s < sections.length; s++) observer.observe(sections[s]);
    for (var k = 0; k < cards.length; k++) observer.observe(cards[k]);
  }

  window.addEventListener('hashchange', fromHash);
  fromHash();
})();

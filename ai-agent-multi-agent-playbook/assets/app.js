(function () {
  // Copy buttons
  document.querySelectorAll('[data-copy]').forEach(function (btn) {
    btn.addEventListener('click', function () {
      var block = btn.closest('.prompt');
      var code = block ? block.querySelector('pre') : null;
      if (!code) return;
      var text = code.innerText;

      function success() {
        var original = btn.getAttribute('data-label') || '复制';
        btn.textContent = '已复制';
        btn.classList.add('copied');
        setTimeout(function () {
          btn.textContent = original;
          btn.classList.remove('copied');
        }, 1600);
      }

      function fallback() {
        var ta = document.createElement('textarea');
        ta.value = text;
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        try {
          document.execCommand('copy');
          success();
        } catch (e) {
          btn.textContent = '请手动选择';
        }
        document.body.removeChild(ta);
      }

      if (navigator.clipboard && window.isSecureContext) {
        navigator.clipboard.writeText(text).then(success).catch(fallback);
      } else {
        fallback();
      }
    });
  });

  // Reading progress
  var bar = document.getElementById('progressBar');
  var backTop = document.getElementById('backTop');

  function onScroll() {
    var doc = document.documentElement;
    var max = doc.scrollHeight - doc.clientHeight;
    var progress = max > 0 ? (doc.scrollTop / max) * 100 : 0;
    if (bar) bar.style.width = progress + '%';
    if (backTop) backTop.classList.toggle('show', doc.scrollTop > 900);
  }
  document.addEventListener('scroll', onScroll, { passive: true });
  onScroll();

  if (backTop) {
    backTop.addEventListener('click', function () {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    });
  }

  // Active TOC link
  var links = Array.prototype.slice.call(document.querySelectorAll('.toc a[href^="#"]'));
  var sections = links
    .map(function (a) {
      return document.querySelector(a.getAttribute('href'));
    })
    .filter(Boolean);

  if ('IntersectionObserver' in window && sections.length) {
    var observer = new IntersectionObserver(
      function (entries) {
        entries.forEach(function (entry) {
          if (entry.isIntersecting) {
            var id = entry.target.id;
            links.forEach(function (a) {
              a.classList.toggle('active', a.getAttribute('href') === '#' + id);
            });
          }
        });
      },
      { rootMargin: '-12% 0px -72% 0px', threshold: 0 }
    );
    sections.forEach(function (s) {
      observer.observe(s);
    });
  }

  // Mermaid diagrams
  if (window.mermaid) {
    mermaid.initialize({
      startOnLoad: false,
      theme: 'base',
      securityLevel: 'loose',
      fontFamily: '"PingFang SC","Hiragino Sans GB","Noto Sans SC","Microsoft YaHei",sans-serif',
      themeVariables: {
        primaryColor: '#EAF1ED',
        primaryTextColor: '#1E2A26',
        primaryBorderColor: '#145B4B',
        lineColor: '#8CA099',
        secondaryColor: '#F4E7DB',
        tertiaryColor: '#FFFDF8',
        noteBkgColor: '#F4E7DB',
        noteTextColor: '#1E2A26',
        noteBorderColor: '#B86B3D',
        clusterBkg: '#FFFDF8',
        clusterBorder: '#DDD6C7',
        fontSize: '13px'
      },
      flowchart: {
        curve: 'basis',
        htmlLabels: true,
        padding: 16,
        nodeSpacing: 34,
        rankSpacing: 46
      }
    });
    mermaid.run({ querySelector: '.mermaid' }).catch(function (err) {
      console.error('Mermaid render failed:', err);
    });
  }
})();

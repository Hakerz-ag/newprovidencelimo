/* New Providence Limo — interactions */
(function () {
  'use strict';

  // current year in footer
  var y = document.getElementById('year');
  if (y) y.textContent = new Date().getFullYear();

  // mobile nav toggle
  var toggle = document.querySelector('.nav-toggle');
  var links = document.getElementById('navlinks');
  if (toggle && links) {
    toggle.addEventListener('click', function () {
      var open = links.classList.toggle('open');
      toggle.setAttribute('aria-expanded', open ? 'true' : 'false');
    });
    // close after tapping a link (mobile)
    links.addEventListener('click', function (e) {
      if (e.target.closest('a')) {
        links.classList.remove('open');
        toggle.setAttribute('aria-expanded', 'false');
      }
    });
  }

  /* ------------------------------------------------------------------
     Forms: AJAX to FormSubmit (https://formsubmit.co/ajax/<email>)
     - stays on page, no redirect to formsubmit.co (avoids their
       Cloudflare wall in front of the classic POST endpoint)
     - first submission triggers FormSubmit's activation email to the
       site owner; once activated all deliveries are automatic
  ------------------------------------------------------------------ */
  var ENDPOINT = 'https://npl-site-iota.vercel.app/api/contact';

  function setStatus(form, msg, ok) {
    var el = form.querySelector('.form-status');
    if (!el) return;
    el.textContent = msg;
    el.style.color = ok ? '#1a7a3c' : '#b3261e';
    el.style.fontWeight = '600';
  }

  document.querySelectorAll('form.quote-card').forEach(function (form) {
    form.dataset.hasHandler = 'yes';
    form.addEventListener('submit', function (e) {
      e.preventDefault(); // handle it here, stay on page

      var btn = form.querySelector('button[type="submit"]');
      var btnLabel = btn ? btn.textContent : 'Send';

      // build the payload from all named fields
      var data = {};
      var fd = new FormData(form);
      fd.forEach(function (v, k) { data[k] = v; });
      // page identifier for the inbox
      data['_subject'] = data['_subject'] || 'New message — newprovidencelimo.com';
      data['_replyto'] = data.email || '';

      if (btn) { btn.disabled = true; btn.textContent = 'Sending…'; }
      setStatus(form, 'Sending your message…', true);

      fetch(ENDPOINT, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' },
        body: JSON.stringify(data)
      })
        .then(function (r) {
          if (!r.ok) throw new Error('HTTP ' + r.status);
          return r.json();
        })
        .then(function (res) {
          if (res && (res.ok === true || res.ok === 'true' || res.success === 'true' || res.success === true)) {
            setStatus(form, '✓ Sent! We got it and will reach out shortly. Urgent? Call (908) 560-8568.', true);
            form.reset();
          } else {
            throw new Error(res && res.message ? res.message : 'Unknown response');
          }
        })
        .catch(function (err) {
          // network / endpoint blocked → friendly mailto fallback link
          var body = '';
          var fd2 = new FormData(form);
          fd2.forEach(function (v, k) { if (!k.startsWith('_')) body += k + ': ' + v + '\n'; });
          var mailto = 'mailto:pranoymaz@gmail.com' +
            '?subject=' + encodeURIComponent('Website message — New Providence Limo') +
            '&body=' + encodeURIComponent(body.trim());
          setStatus(form, '', false);
          var el = form.querySelector('.form-status');
          if (el) {
            el.innerHTML = 'Could not send automatically. ' +
              '<a href="' + mailto + '">Tap here to send by email</a> ' +
              'or call <a href="tel:+19085608568">(908) 560-8568</a>';
            el.style.color = '#b3261e';
          }
        })
        .finally(function () {
          if (btn) { btn.disabled = false; btn.textContent = btnLabel; }
        });
    });
  });
})();

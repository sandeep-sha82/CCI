import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

Deno.serve(async (request) => {
  if (request.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (request.method !== 'POST') return new Response('Method not allowed', { status: 405, headers: cors });
  const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
  const anonKey = Deno.env.get('SUPABASE_ANON_KEY')!;
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
  const authorization = request.headers.get('Authorization') || '';
  const userClient = createClient(supabaseUrl, anonKey, { global: { headers: { Authorization: authorization } }, auth: { persistSession: false } });
  const { data: authData, error: authError } = await userClient.auth.getUser();
  if (authError || !authData.user) return new Response('Unauthorized', { status: 401, headers: cors });

  const { order_id: orderId } = await request.json();
  if (typeof orderId !== 'string') return new Response('Missing order_id', { status: 400, headers: cors });
  const adminClient = createClient(supabaseUrl, serviceKey, { auth: { persistSession: false } });
  const { data: order, error } = await adminClient.from('service_orders')
    .select('id,user_id,status,subtotal,contact_email,contact_phone,created_at,order_items(service_title,quantity,unit_price)')
    .eq('id', orderId).eq('user_id', authData.user.id).single();
  if (error || !order) return new Response('Order not found', { status: 404, headers: cors });

  const apiKey = Deno.env.get('RESEND_API_KEY');
  const recipient = Deno.env.get('ADMIN_NOTIFICATION_EMAIL');
  if (!apiKey || !recipient) return new Response(JSON.stringify({ saved: true, notification: 'not_configured' }), { status: 200, headers: { ...cors, 'Content-Type': 'application/json' } });
  const itemLines = (order.order_items || []).map((item: { service_title: string; quantity: number; unit_price: number }) => `${item.quantity} × ${item.service_title} — ₹${item.unit_price}`).join('\n');
  const email = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      from: Deno.env.get('EMAIL_FROM') || 'SevaDesk orders <orders@resend.dev>',
      to: [recipient],
      subject: `New SevaDesk request ${order.id.slice(0, 8).toUpperCase()}`,
      text: `A customer placed a service request.\n\nRequest: ${order.id}\nEmail: ${order.contact_email || 'Not provided'}\nPhone: ${order.contact_phone || 'Not provided'}\n\n${itemLines}\n\nCurrent total: ₹${order.subtotal}\n\nSign in to the SevaDesk admin app to review and update progress.`,
    }),
  });
  if (!email.ok) return new Response(JSON.stringify({ saved: true, notification: 'failed' }), { status: 502, headers: { ...cors, 'Content-Type': 'application/json' } });
  return new Response(JSON.stringify({ saved: true, notification: 'sent' }), { status: 200, headers: { ...cors, 'Content-Type': 'application/json' } });
});

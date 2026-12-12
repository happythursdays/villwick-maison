# Checks against the live database using only the public key and the public
# demo logins. Nothing here changes data. Where a check tries a change, it uses
# the value that is already there, or puts the old value back if a change slips through.
import pytest

from conftest import DEMO, SUPABASE_URL, call, sign_in
from test_static import photo_list

# ==========================================
# 1. What must stay private
# ==========================================
# Each table with its id column. Asking for all columns and for the id alone
# catches both kinds of lock: hidden columns and hidden rows.
PRIVATE_TABLES = {
    'customers': 'customer_id', 'customer_addresses': 'address_id', 'consent_log': 'consent_id',
    'orders': 'order_id', 'order_items': 'order_item_id', 'order_status_history': 'order_id',
    'payments': 'payment_id', 'returns': 'return_id', 'sessions': 'session_id', 'events': 'event_id',
    'carts': 'cart_id', 'cart_items': 'cart_item_id', 'checkout_sessions': 'checkout_id',
    'wishlist_items': 'wishlist_item_id', 'staff_profiles': 'staff_id', 'price_changes': 'price_change_id',
    'inventory': 'variant_id', 'chat_conversations': 'conversation_id', 'chat_messages': 'message_id',
}
# Shop tables share only some columns with visitors (costs stay hidden), so each check asks for the id
PUBLIC_TABLES = {'products': 'product_id', 'categories': 'category_id', 'collections': 'collection_id',
                 'product_variants': 'variant_id', 'bundles': 'bundle_id'}
PRIVATE_SCHEMAS = ['analytics', 'monitor', 'auth']

WHO = ['public visitor'] + list(DEMO)


def token_for(who):
    return None if who == 'public visitor' else sign_in(who)['access_token']


def user_id(who):
    return sign_in(who)['user']['id']


def is_locked(status, body):
    # Locked means an error, or an empty answer
    return status >= 400 or body == []


# ==========================================
# 2. The public key works at all
# ==========================================
@pytest.mark.parametrize('table', PUBLIC_TABLES)
def test_shop_tables_are_readable(table):
    # Without this, every "locked" result below could just mean a broken key
    status, body = call('GET', f'/rest/v1/{table}?select={PUBLIC_TABLES[table]}&limit=1')
    assert status == 200 and len(body) == 1, f'{table} is not readable: {status} {body}'


def test_demo_accounts_listed_in_readme():
    assert set(DEMO) == {'superadmin', 'admin', 'datascientist'}, f'demo accounts found: {list(DEMO)}'


# ==========================================
# 3. Private data stays private
# ==========================================
@pytest.mark.parametrize('who', WHO)
@pytest.mark.parametrize('table', PRIVATE_TABLES)
def test_private_tables_are_locked(table, who):
    if table == 'staff_profiles' and who != 'public visitor':
        # Staff see only some columns of their own row, so ask for the id alone
        status, body = call('GET', '/rest/v1/staff_profiles?select=staff_id', token=token_for(who))
        # Staff may read their own profile and nobody else's
        assert status == 200, f'{who} cannot read its own profile: {status} {body}'
        assert all(row['staff_id'] == user_id(who) for row in body), f'{who} can read other staff profiles'
        return
    for columns in ('*', PRIVATE_TABLES[table]):
        status, body = call('GET', f'/rest/v1/{table}?select={columns}&limit=5', token=token_for(who))
        # A wrong column name would look locked, so catch the test's own mistake
        assert not (isinstance(body, dict) and body.get('code') == '42703'), f'no column {columns} in {table}'
        assert is_locked(status, body), f'{who} can read {table} ({columns}): {body}'


@pytest.mark.parametrize('who', WHO)
@pytest.mark.parametrize('schema', PRIVATE_SCHEMAS)
def test_private_schemas_are_closed(schema, who):
    table = {'analytics': 'dim_customer', 'monitor': 'customers', 'auth': 'users'}[schema]
    status, body = call('GET', f'/rest/v1/{table}?select=*&limit=1', token=token_for(who), profile=schema)
    assert is_locked(status, body), f'{who} can read the {schema} schema: {body}'


@pytest.mark.parametrize('who', ['public visitor', 'admin'])
def test_dashboards_closed_to_other_roles(who):
    status, body = call('POST', '/rest/v1/rpc/analytics_summary', token=token_for(who), body={})
    assert status >= 400, f'{who} can open the dashboards'


@pytest.mark.parametrize('who', ['superadmin', 'datascientist'])
def test_dashboards_open_to_their_roles(who):
    status, body = call('POST', '/rest/v1/rpc/analytics_summary', token=token_for(who), body={})
    assert status == 200, f'{who} cannot open the dashboards: {body}'


@pytest.mark.parametrize('who', ['public visitor', 'admin', 'datascientist'])
def test_staff_list_closed_to_other_roles(who):
    status, body = call('POST', '/rest/v1/rpc/list_staff', token=token_for(who), body={})
    assert is_locked(status, body), f'{who} can list staff: {body}'


def test_demo_super_admin_cannot_see_real_staff_emails():
    status, body = call('POST', '/rest/v1/rpc/list_staff', token=token_for('superadmin'), body={})
    assert status == 200, body
    shown = [row.get('email') for row in body if not row.get('email', '').endswith('@villwick.example')]
    assert all(email == 'Hidden in the demo' for email in shown), f'real staff emails are visible: {shown}'


# ==========================================
# 4. Demo accounts cannot change anything
# ==========================================
def refused(status, body):
    return status >= 400 and 'demo' in str(body).lower()


@pytest.mark.parametrize('who', ['superadmin', 'admin'])
def test_demo_cannot_change_products(who):
    status, rows = call('GET', '/rest/v1/products?select=product_id&is_active=eq.true&limit=1')
    product_id = rows[0]['product_id']
    # Setting an active product to active again changes nothing, even if it went through
    status, body = call('POST', '/rest/v1/rpc/staff_set_product_active', token=token_for(who),
                        body={'p_product_id': product_id, 'p_active': True})
    assert refused(status, body), f'{who} was not refused: {status} {body}'


@pytest.mark.parametrize('who', list(DEMO))
def test_demo_cannot_change_own_name(who):
    status, rows = call('GET', '/rest/v1/staff_profiles?select=display_name', token=token_for(who))
    name = rows[0]['display_name']
    status, body = call('POST', '/rest/v1/rpc/update_my_staff_name', token=token_for(who), body={'new_name': name})
    assert refused(status, body), f'{who} was not refused: {status} {body}'


@pytest.mark.parametrize('who', list(DEMO))
def test_demo_cannot_change_password(who):
    token = token_for(who)
    password = DEMO[who]['password']
    status, body = call('PUT', '/auth/v1/user', token=token, profile=None, body={'password': password + '-guard'})
    if status < 400:
        # It went through, so put the public password back before failing
        call('PUT', '/auth/v1/user', token=token, profile=None, body={'password': password})
    assert status >= 400, f'{who} changed its password'


@pytest.mark.parametrize('who', list(DEMO))
def test_demo_cannot_change_email_or_phone(who):
    token = token_for(who)
    call('PUT', '/auth/v1/user', token=token, profile=None, body={'email': f'guard-{who}@villwick.example'})
    call('PUT', '/auth/v1/user', token=token, profile=None, body={'phone': '639170000000'})
    status, user = call('GET', '/auth/v1/user', token=token, profile=None)
    assert status == 200, user
    assert user.get('email') == DEMO[who]['email'], f'{who} email changed to {user.get("email")}'
    assert not user.get('new_email'), f'{who} has a pending email change to {user.get("new_email")}'
    assert not user.get('phone') and not user.get('new_phone'), f'{who} phone changed'


# ==========================================
# 5. Help chat
# ==========================================
def test_guests_cannot_message_the_team():
    status, body = call('POST', '/rest/v1/rpc/chat_start', body={'p_topic': 'other', 'p_body': 'guard check'})
    assert status >= 400, f'a guest could start a conversation: {body}'


@pytest.mark.parametrize('who', ['public visitor', 'datascientist'])
def test_messages_closed_to_other_roles(who):
    status, body = call('POST', '/rest/v1/rpc/staff_chats', token=token_for(who), body={'p_status': 'open'})
    assert status >= 400, f'{who} can read customer messages: {body}'


@pytest.mark.parametrize('who', ['superadmin', 'admin'])
def test_demo_sees_only_sample_messages(who):
    status, body = call('POST', '/rest/v1/rpc/staff_chats', token=token_for(who), body={'p_status': 'open'})
    assert status == 200, f'{who} cannot open Messages: {body}'
    # The three sample conversations belong to simulated customers made by the simulator
    status, resolved = call('POST', '/rest/v1/rpc/staff_chats', token=token_for(who), body={'p_status': 'resolved'})
    assert len(body) + len(resolved) <= 3, f'{who} sees more than the sample conversations'


@pytest.mark.parametrize('who', ['superadmin', 'admin'])
@pytest.mark.parametrize('action', ['staff_chat_reply', 'staff_chat_set_status'])
def test_demo_cannot_answer_messages(who, action):
    # A made-up conversation: the demo check comes first, so nothing is written either way
    args = {'p_conversation_id': '00000000-0000-0000-0000-000000000000'}
    args.update({'p_body': 'guard check'} if action == 'staff_chat_reply' else {'p_status': 'resolved'})
    status, body = call('POST', f'/rest/v1/rpc/{action}', token=token_for(who), body=args)
    assert refused(status, body), f'{who} was not refused: {status} {body}'


def test_admin_sees_only_own_chats():
    # Migration 0029: two samples belong to the demo Admin and one is unassigned,
    # so the demo Super Admin sees one chat more than the demo Admin
    status, boss = call('POST', '/rest/v1/rpc/staff_chats', token=token_for('superadmin'), body={'p_status': 'open'})
    assert status == 200, f'Messages could not be read: {boss}'
    assert boss, 'the demo has no sample chats'
    assert 'assigned_name' in boss[0], 'chats have no owner yet: run migration 0029'
    status, admin = call('POST', '/rest/v1/rpc/staff_chats', token=token_for('admin'), body={'p_status': 'open'})
    assert status == 200, f'Messages could not be read: {admin}'
    assert len(admin) < len(boss), 'the demo Admin sees the same chats as the demo Super Admin'
    assert all(row['is_mine'] for row in admin), 'the demo Admin sees a chat that is not theirs'


@pytest.mark.parametrize('who', ['superadmin', 'admin'])
def test_demo_cannot_switch_to_away(who):
    status, body = call('POST', '/rest/v1/rpc/set_my_chat_away', token=token_for(who), body={'p_away': True})
    assert refused(status, body), f'{who} could change the away switch: {status} {body}'


@pytest.mark.parametrize('who', ['public visitor', 'datascientist'])
@pytest.mark.parametrize('action', ['my_chat_away', 'set_my_chat_away'])
def test_away_switch_closed_to_other_roles(who, action):
    args = {'p_away': False} if action == 'set_my_chat_away' else {}
    status, body = call('POST', f'/rest/v1/rpc/{action}', token=token_for(who), body=args)
    assert status >= 400, f'{who} could use {action}: {body}'


# ==========================================
# 6. Photos are online
# ==========================================
@pytest.mark.parametrize('photo', photo_list())
def test_photo_is_in_the_bucket(photo):
    status, body = call('HEAD', f'/storage/v1/object/public/product-photos/{photo}', profile=None)
    assert status == 200, f'{photo} is missing from the product-photos bucket ({SUPABASE_URL})'

import { useEffect, useState } from 'react';
import { Alert, Button, Input, Form, Card } from 'antd';
import { LockOutlined } from '@ant-design/icons';
import { api, errText, message } from '../api.js';

// ---------------- 1.4 管理员密码 ----------------
export default function PasswordPage() {
  const [form] = Form.useForm();
  const [authRequired, setAuthRequired] = useState(true);

  useEffect(() => {
    api('/meta').then((d) => {
      if (typeof d?.auth_required === 'boolean') setAuthRequired(d.auth_required);
    }).catch(() => {});
  }, []);

  const submit = async () => {
    try {
      const v = await form.validateFields();
      await api('/password', { method: 'POST', body: JSON.stringify(v) });
      try { sessionStorage.removeItem('gw_admin_token'); } catch (e) { /* ignore */ }
      message.success('密码已修改，请重新登录');
      setTimeout(() => { window.location.href = '/admin/login?next=/admin/app'; }, 1000);
    } catch (e) { if (e.errorFields) return; message.error(errText(e)); }
  };

  return (
    <Card title="修改管理员密码" style={{ maxWidth: 480, margin: '0 auto' }}>
      {!authRequired && (
        <Alert
          type="info"
          showIcon
          style={{ marginBottom: 'var(--gw-sp-12)' }}
          message="当前尚未启用密码（开发模式），设置后将开启控制台登录验证。"
        />
      )}
      <Form form={form} layout="vertical" onFinish={submit}>
        {authRequired && (
          <Form.Item name="old_password" label="当前密码" rules={[{ required: true }]}>
            <Input.Password />
          </Form.Item>
        )}
        <Form.Item name="new_password" label="新密码（至少 8 位）" rules={[{ required: true, min: 8 }]}>
          <Input.Password />
        </Form.Item>
        <Form.Item dependencies={['new_password']} noStyle>
          {({ getFieldValue }) => (
            <Form.Item name="confirm" label="确认新密码"
              rules={[{ required: true }, {
                validator: (_, v) => v === getFieldValue('new_password')
                  ? Promise.resolve() : Promise.reject(new Error('两次输入不一致')),
              }]}>
              <Input.Password />
            </Form.Item>
          )}
        </Form.Item>
        <Button type="primary" htmlType="submit" icon={<LockOutlined />}>修改密码</Button>
      </Form>
    </Card>
  );
}


